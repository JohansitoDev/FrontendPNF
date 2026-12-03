"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { ProblemAlert } from "@/components/iam/problem-alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { bffRequest } from "@/lib/client-api";
import type { Problem } from "@/lib/problem";

const MAX_REASON = 500;

/** Revoca una asignación con motivo obligatorio y confirmación (la fila no se borra; queda auditada). */
export function RevokeButton({ userId, assignmentId, roleLabel }: { userId: string; assignmentId: string; roleLabel: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const fieldId = `motivo-${assignmentId}`;

  function close() {
    setOpen(false);
    setError(null);
    setProblem(null);
  }

  async function confirm() {
    if (busy.current) return;
    const text = reason.trim();
    if (!text) {
      setError("El motivo es obligatorio.");
      document.getElementById(fieldId)?.focus();
      return;
    }
    if (text.length > MAX_REASON) {
      setError(`Máximo ${MAX_REASON} caracteres.`);
      return;
    }
    busy.current = true;
    setPending(true);
    setProblem(null);
    try {
      const result = await bffRequest("POST", `users/${encodeURIComponent(userId)}/roles/${encodeURIComponent(assignmentId)}/revoke`, { body: { reason: text } });
      if (!result.ok) {
        setProblem(result.problem);
        return;
      }
      setReason("");
      close();
      router.refresh();
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)} aria-label={`Revocar el rol ${roleLabel}`}>
        Revocar
      </Button>
      <ConfirmDialog open={open} title={`¿Revocar el rol ${roleLabel}?`} confirmLabel={pending ? "Revocando…" : "Revocar rol"} onConfirm={() => void confirm()} onCancel={close}>
        <p>La asignación queda revocada, no se borra, y el cambio se audita con el motivo.</p>
        <div>
          <Label htmlFor={fieldId}>Motivo (obligatorio)</Label>
          <Textarea
            id={fieldId}
            value={reason}
            maxLength={MAX_REASON}
            aria-required="true"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${fieldId}-error` : undefined}
            onChange={(e) => {
              setReason(e.target.value);
              setError(null);
            }}
          />
          {error ? (
            <p id={`${fieldId}-error`} className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
        </div>
        {problem ? <ProblemAlert title="No se pudo revocar el rol." problem={problem} testId="error-revocar" /> : null}
      </ConfirmDialog>
    </>
  );
}
