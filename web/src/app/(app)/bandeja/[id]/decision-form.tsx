"use client";

import Link from "next/link";
import { useRef, useState } from "react";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { Alert, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { TASKS_CHANGED_EVENT } from "@/lib/events";
import { networkProblem, problemMessage, readProblem, type Problem } from "@/lib/problem";

const OPTIONS = [
  { value: "approve", label: "Aprobar" },
  { value: "return", label: "Devolver" },
  { value: "reject", label: "Rechazar" },
] as const;

type Decision = (typeof OPTIONS)[number]["value"];

const OPTION_LABEL: Record<Decision, string> = { approve: "Aprobar", return: "Devolver", reject: "Rechazar" };

const OUTCOME_TEXT: Record<Decision, string> = {
  approve: "La tarea fue aprobada.",
  return: "La tarea fue devuelta.",
  reject: "La tarea fue rechazada.",
};

export function DecisionForm({ taskId }: { taskId: string }) {
  const [decision, setDecision] = useState<Decision | "">("");
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [done, setDone] = useState<Decision | null>(null);
  const [confirming, setConfirming] = useState(false);
  // Idempotency-Key: se genera al abrir el formulario y se reutiliza en los reintentos idénticos
  // (el servidor devuelve el resultado original). Si el usuario cambia la decisión o el motivo se
  // genera una nueva, porque el servidor rechazaría la misma clave con otro cuerpo.
  const keyRef = useRef<{ key: string; fingerprint: string } | null>(null);
  if (keyRef.current === null) keyRef.current = { key: crypto.randomUUID(), fingerprint: "" };

  const trimmed = reason.trim();
  const fieldErrors = new Map((problem?.errors ?? []).map((e) => [e.field.split(".").pop() ?? e.field, e.message]));

  /** Valida y pide confirmación; el envío real ocurre en `send` tras confirmar en el diálogo. */
  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !decision) return;
    if (!trimmed) {
      setProblem({
        type: "about:blank",
        title: "",
        status: 422,
        detail: "El motivo es obligatorio.",
        correlationId: null,
        errors: [{ field: "reason", message: "El motivo es obligatorio." }],
      });
      return;
    }
    setProblem(null);
    setConfirming(true);
  }

  async function send() {
    setConfirming(false);
    if (pending || !decision) return;
    const fingerprint = JSON.stringify([decision, trimmed]);
    const current = keyRef.current as { key: string; fingerprint: string };
    if (current.fingerprint && current.fingerprint !== fingerprint) {
      keyRef.current = { key: crypto.randomUUID(), fingerprint };
    } else {
      current.fingerprint = fingerprint;
    }
    setPending(true);
    setProblem(null);
    try {
      const response = await fetch(`/bff/api/workflow/tasks/${encodeURIComponent(taskId)}/decisions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": (keyRef.current as { key: string }).key,
          "X-SIGAP-CSRF": "1",
        },
        body: JSON.stringify({ decision, reason: trimmed }),
      });
      if (response.ok) {
        setDone(decision);
        window.dispatchEvent(new Event(TASKS_CHANGED_EVENT));
        return;
      }
      if (response.status === 401) {
        // Navegación completa: /auth/login es un Route Handler, no una página de Next.
        const login = new URL("/auth/login", window.location.origin);
        login.searchParams.set("returnTo", `/bandeja/${taskId}`);
        window.location.assign(login);
        return;
      }
      setProblem(await readProblem(response));
    } catch {
      setProblem(networkProblem());
    } finally {
      setPending(false);
    }
  }

  if (done) {
    return (
      <div aria-live="polite">
        <Alert variant="success" role="status" data-testid="decision-hecha">
          <AlertTitle>{OUTCOME_TEXT[done]}</AlertTitle>
          <p>
            <Link href="/bandeja" className="underline underline-offset-2">
              Volver a la bandeja
            </Link>
          </p>
        </Alert>
      </div>
    );
  }

  const reasonError = fieldErrors.get("reason");
  const decisionError = fieldErrors.get("decision");
  return (
    <Card>
      <CardHeader>
        <CardTitle>Decidir tarea</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} noValidate className="space-y-4" aria-busy={pending}>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Decisión (obligatoria)</legend>
            {OPTIONS.map((option) => (
              <div key={option.value} className="flex items-center gap-2">
                <input
                  id={`decision-${option.value}`}
                  type="radio"
                  name="decision"
                  value={option.value}
                  checked={decision === option.value}
                  onChange={() => setDecision(option.value)}
                  className="size-4"
                  required
                />
                <Label htmlFor={`decision-${option.value}`}>{option.label}</Label>
              </div>
            ))}
            {decisionError ? <p className="text-sm text-destructive">{decisionError}</p> : null}
          </fieldset>

          <div>
            <Label htmlFor="motivo">Motivo (obligatorio)</Label>
            <Textarea
              id="motivo"
              name="reason"
              value={reason}
              maxLength={2000}
              required
              aria-required="true"
              aria-invalid={reasonError ? true : undefined}
              aria-describedby={reasonError ? "motivo-error" : "motivo-ayuda"}
              onChange={(e) => setReason(e.target.value)}
            />
            <p id="motivo-ayuda" className="text-xs text-muted-foreground">
              Máximo 2000 caracteres. Queda registrado en el historial.
            </p>
            {reasonError ? (
              <p id="motivo-error" className="text-sm text-destructive">
                {reasonError}
              </p>
            ) : null}
          </div>

          <div aria-live="assertive" role="status">
            {problem ? (
              <Alert variant="destructive" role="alert" data-testid="error-decision">
                <AlertTitle>No se pudo registrar la decisión.</AlertTitle>
                <p>{problemMessage(problem)}</p>
                {problem.correlationId ? <p className="mt-1 text-xs">Referencia de soporte: {problem.correlationId}</p> : null}
              </Alert>
            ) : null}
          </div>

          <Button type="submit" disabled={pending || !decision}>
            {pending ? "Enviando…" : "Registrar decisión"}
          </Button>
        </form>
        <ConfirmDialog
          open={confirming}
          title={`¿Confirmar: ${decision ? OPTION_LABEL[decision] : ""}?`}
          confirmLabel="Confirmar decisión"
          onConfirm={() => void send()}
          onCancel={() => setConfirming(false)}
        >
          <p>La decisión queda registrada en el historial y no se puede deshacer.</p>
          <p>
            <span className="font-medium">Motivo:</span> {trimmed}
          </p>
        </ConfirmDialog>
      </CardContent>
    </Card>
  );
}
