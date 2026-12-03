"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Alert, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { bffRequest } from "@/lib/client-api";
import { problemMessage, type Problem } from "@/lib/problem";
import { APPLY_AT, APPLY_AT_LABELS, ROUNDING_MODE_LABELS, ROUNDING_MODES } from "@/lib/settings";

const SELECT_CLASS = "min-h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm disabled:opacity-60";

interface RoundingPolicyView {
  mode: string;
  apply_at: string;
  version: number;
}

/** Política de redondeo (una por institución): `PUT` con `If-Match` (`"0"` crea; luego el ETag vigente). */
export function RoundingForm({
  policy: initialPolicy,
  etag: initialEtag,
  canManage,
}: {
  policy: RoundingPolicyView | null;
  etag: string;
  canManage: boolean;
}) {
  const router = useRouter();
  const [policy, setPolicy] = useState(initialPolicy);
  const [etag, setEtag] = useState(initialEtag);
  const [mode, setMode] = useState(initialPolicy?.mode ?? "");
  const [applyAt, setApplyAt] = useState(initialPolicy?.apply_at ?? "");
  const [errors, setErrors] = useState<{ mode?: string; apply_at?: string }>({});
  const [problem, setProblem] = useState<Problem | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  function adopt(saved: RoundingPolicyView, response: Response) {
    setPolicy(saved);
    setEtag(response.headers.get("etag") ?? `"${saved.version}"`);
    setMode(saved.mode);
    setApplyAt(saved.apply_at);
    router.refresh();
  }

  /** Tras un 412: vuelve a leer la política vigente (y su ETag) y descarta los cambios locales. */
  async function reload() {
    setPending(true);
    try {
      const result = await bffRequest("GET", "settings/rounding");
      if (result.ok) {
        adopt((await result.response.json()) as RoundingPolicyView, result.response);
        setProblem(null);
        setNotice("Se cargó la política vigente.");
      } else if (result.problem.type === "/problems/rounding-not-configured") {
        setPolicy(null);
        setEtag('"0"');
        setProblem(null);
      } else {
        setProblem(result.problem);
      }
    } finally {
      setPending(false);
    }
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !canManage) return;
    setNotice(null);
    setProblem(null);
    const found: { mode?: string; apply_at?: string } = {};
    if (!mode) found.mode = "Seleccione el modo de redondeo.";
    if (!applyAt) found.apply_at = "Seleccione dónde se aplica.";
    setErrors(found);
    if (found.mode) return document.getElementById("cfg-mode")?.focus();
    if (found.apply_at) return document.getElementById("cfg-apply_at")?.focus();
    setPending(true);
    try {
      const result = await bffRequest("PUT", "settings/rounding", { body: { mode, apply_at: applyAt }, ifMatch: etag });
      if (result.ok) {
        setNotice(policy ? "Política de redondeo actualizada." : "Política de redondeo creada.");
        adopt((await result.response.json()) as RoundingPolicyView, result.response);
      } else {
        setProblem(result.problem);
      }
    } finally {
      setPending(false);
    }
  }

  const stale = problem?.type === "/problems/precondition-failed";
  return (
    <div className="space-y-4">
      <div aria-live="polite" role="status" className="empty:hidden">
        {notice ? (
          <Alert variant="success" data-testid="aviso-exito">
            <AlertTitle>{notice}</AlertTitle>
          </Alert>
        ) : null}
      </div>
      {!policy ? (
        <Alert role="status" data-testid="sin-politica">
          <AlertTitle>No hay política de redondeo configurada.</AlertTitle>
          <p>Mientras no exista, los cálculos que dependen del redondeo no se cierran.</p>
        </Alert>
      ) : null}
      <Card>
        <CardHeader>
          <h2 className="text-lg font-semibold">{policy ? "Política vigente" : "Definir la política"}</h2>
        </CardHeader>
        <CardContent>
          <form onSubmit={(event) => void submit(event)} noValidate aria-busy={pending} className="max-w-2xl space-y-4" data-testid="formulario-redondeo">
            <div>
              <Label htmlFor="cfg-mode">Modo de redondeo (obligatorio)</Label>
              <select id="cfg-mode" className={SELECT_CLASS} value={mode} disabled={pending || !canManage} aria-required="true" aria-invalid={errors.mode ? true : undefined} aria-describedby={errors.mode ? "cfg-mode-error" : undefined} onChange={(e) => setMode(e.target.value)}>
                <option value="">Seleccione…</option>
                {ROUNDING_MODES.map((m) => (
                  <option key={m} value={m}>
                    {ROUNDING_MODE_LABELS[m]}
                  </option>
                ))}
              </select>
              {errors.mode ? (
                <p id="cfg-mode-error" className="text-sm text-destructive">
                  {errors.mode}
                </p>
              ) : null}
            </div>
            <div>
              <Label htmlFor="cfg-apply_at">Se aplica a (obligatorio)</Label>
              <select id="cfg-apply_at" className={SELECT_CLASS} value={applyAt} disabled={pending || !canManage} aria-required="true" aria-invalid={errors.apply_at ? true : undefined} aria-describedby={errors.apply_at ? "cfg-apply_at-error" : undefined} onChange={(e) => setApplyAt(e.target.value)}>
                <option value="">Seleccione…</option>
                {APPLY_AT.map((a) => (
                  <option key={a} value={a}>
                    {APPLY_AT_LABELS[a]}
                  </option>
                ))}
              </select>
              {errors.apply_at ? (
                <p id="cfg-apply_at-error" className="text-sm text-destructive">
                  {errors.apply_at}
                </p>
              ) : null}
            </div>
            <div aria-live="assertive" role="status" className="empty:hidden">
              {problem ? (
                <Alert variant="destructive" role="alert" data-testid="error-formulario">
                  <AlertTitle>No se pudo guardar.</AlertTitle>
                  <p>{problemMessage(problem)}</p>
                  {problem.correlationId ? <p className="mt-1 text-xs">Referencia de soporte: {problem.correlationId}</p> : null}
                  {stale ? (
                    <Button variant="outline" className="mt-2" onClick={() => void reload()} disabled={pending}>
                      Cargar la versión vigente
                    </Button>
                  ) : null}
                </Alert>
              ) : null}
            </div>
            {canManage ? (
              <Button type="submit" disabled={pending} data-testid="guardar">
                {pending ? "Guardando…" : policy ? "Guardar cambios" : "Definir política"}
              </Button>
            ) : (
              <p className="text-sm text-muted-foreground">Solo lectura: no tiene permiso para modificar la política.</p>
            )}
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
