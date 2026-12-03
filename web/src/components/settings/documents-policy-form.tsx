"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";

import { Alert, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { bffRequest } from "@/lib/client-api";
import {
  HARD_MAX_SIZE_BYTES,
  policyFieldErrors,
  policyPayload,
  policyToForm,
  TYPE_CODES,
  TYPE_LABELS,
  validatePolicyForm,
  type DocumentPolicy,
  type PolicyFormErrors,
  type PolicyFormValues,
} from "@/lib/documents";
import { problemMessage, type Problem } from "@/lib/problem";

/** Política de documentos (una por institución): `PUT` con `If-Match` (`"0"` crea; luego el ETag). */
export function DocumentsPolicyForm({
  policy: initialPolicy,
  etag: initialEtag,
  canManage,
}: {
  policy: DocumentPolicy | null;
  etag: string;
  canManage: boolean;
}) {
  const router = useRouter();
  const baseId = useId();
  const [policy, setPolicy] = useState(initialPolicy);
  const [etag, setEtag] = useState(initialEtag);
  const [values, setValues] = useState<PolicyFormValues>(policyToForm(initialPolicy));
  const [errors, setErrors] = useState<PolicyFormErrors>({});
  const [problem, setProblem] = useState<Problem | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const disabled = pending || !canManage;

  function adopt(saved: DocumentPolicy, response: Response) {
    setPolicy(saved);
    setEtag(response.headers.get("etag") ?? `"${saved.version ?? 1}"`);
    setValues(policyToForm(saved));
    router.refresh();
  }

  /** Tras un 412: vuelve a leer la política vigente (y su ETag) y descarta los cambios locales. */
  async function reload() {
    setPending(true);
    try {
      const result = await bffRequest("GET", "documents/policy");
      if (result.ok) {
        adopt((await result.response.json()) as DocumentPolicy, result.response);
        setProblem(null);
        setNotice("Se cargó la política vigente.");
      } else if (result.problem.type === "/problems/document-policy-not-configured") {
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

  function toggleType(code: string, checked: boolean) {
    setValues((v) => ({ ...v, types: checked ? [...v.types, code] : v.types.filter((t) => t !== code) }));
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !canManage) return;
    setNotice(null);
    setProblem(null);
    const found = validatePolicyForm(values);
    setErrors(found);
    const first = (["maxSizeMiB", "types", "allowUnscanned"] as const).find((k) => found[k]);
    if (first) return document.getElementById(`${baseId}-${first}`)?.focus();
    setPending(true);
    try {
      const result = await bffRequest("PUT", "documents/policy", { body: policyPayload(values, policy), ifMatch: etag });
      if (result.ok) {
        setNotice(policy ? "Política de documentos actualizada." : "Política de documentos creada.");
        adopt((await result.response.json()) as DocumentPolicy, result.response);
      } else {
        setProblem(result.problem);
        if (result.problem.status === 422) setErrors(policyFieldErrors(result.problem));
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
          <AlertTitle>No hay política de documentos configurada.</AlertTitle>
          <p>Mientras no exista, no se puede subir ningún archivo (la API responde 409).</p>
        </Alert>
      ) : null}
      <Card>
        <CardHeader>
          <h2 className="text-lg font-semibold">{policy ? "Política vigente" : "Definir la política"}</h2>
        </CardHeader>
        <CardContent>
          <form onSubmit={(event) => void submit(event)} noValidate aria-busy={pending} className="max-w-2xl space-y-5" data-testid="formulario-documentos">
            <div>
              <Label htmlFor={`${baseId}-maxSizeMiB`}>Tamaño máximo por archivo, en MiB (obligatorio)</Label>
              <Input
                id={`${baseId}-maxSizeMiB`}
                inputMode="decimal"
                value={values.maxSizeMiB}
                disabled={disabled}
                aria-required="true"
                aria-invalid={errors.maxSizeMiB ? true : undefined}
                aria-describedby={`${baseId}-maxSizeMiB-help${errors.maxSizeMiB ? ` ${baseId}-maxSizeMiB-error` : ""}`}
                onChange={(e) => setValues((v) => ({ ...v, maxSizeMiB: e.target.value }))}
              />
              <p id={`${baseId}-maxSizeMiB-help`} className="text-xs text-muted-foreground">
                Hasta {HARD_MAX_SIZE_BYTES / (1024 * 1024)} MiB (tope técnico), con hasta 2 decimales. 1 MiB = 1 048 576 bytes.{policy ? ` Valor vigente: ${policy.max_size_bytes} bytes.` : ""}
              </p>
              {errors.maxSizeMiB ? (
                <p id={`${baseId}-maxSizeMiB-error`} className="text-sm text-destructive">
                  {errors.maxSizeMiB}
                </p>
              ) : null}
            </div>

            <fieldset
              className="space-y-2"
              aria-describedby={errors.types ? `${baseId}-types-error` : undefined}
              aria-invalid={errors.types ? true : undefined}
            >
              <legend className="text-sm font-medium">Tipos de archivo permitidos (obligatorio)</legend>
              {TYPE_CODES.map((code, index) => (
                <label key={code} className="flex min-h-10 items-center gap-2 text-sm">
                  <input
                    id={index === 0 ? `${baseId}-types` : undefined}
                    type="checkbox"
                    className="size-4"
                    checked={values.types.includes(code)}
                    disabled={disabled}
                    onChange={(e) => toggleType(code, e.target.checked)}
                  />
                  {TYPE_LABELS[code]}
                </label>
              ))}
              <p className="text-xs text-muted-foreground">El tipo se verifica por el contenido real del archivo, no por su extensión.</p>
              {errors.types ? (
                <p id={`${baseId}-types-error`} className="text-sm text-destructive">
                  {errors.types}
                </p>
              ) : null}
            </fieldset>

            <fieldset
              className="space-y-2"
              aria-describedby={`${baseId}-allowUnscanned-help${errors.allowUnscanned ? ` ${baseId}-allowUnscanned-error` : ""}`}
              aria-invalid={errors.allowUnscanned ? true : undefined}
            >
              <legend className="text-sm font-medium">Descargar archivos sin escanear (obligatorio)</legend>
              <p id={`${baseId}-allowUnscanned-help`} className="text-xs text-muted-foreground">
                Aún no hay antivirus: todo archivo queda «sin escanear». Si no se permite, nadie puede descargarlo hasta que exista el escaneo.
              </p>
              {(
                [
                  ["yes", "Permitir la descarga"],
                  ["no", "No permitir la descarga"],
                ] as const
              ).map(([value, label], index) => (
                <label key={value} className="flex min-h-10 items-center gap-2 text-sm">
                  <input
                    id={index === 0 ? `${baseId}-allowUnscanned` : undefined}
                    type="radio"
                    name={`${baseId}-allowUnscanned`}
                    className="size-4"
                    value={value}
                    checked={values.allowUnscanned === value}
                    disabled={disabled}
                    onChange={() => setValues((v) => ({ ...v, allowUnscanned: value }))}
                  />
                  {label}
                </label>
              ))}
              {errors.allowUnscanned ? (
                <p id={`${baseId}-allowUnscanned-error`} className="text-sm text-destructive">
                  {errors.allowUnscanned}
                </p>
              ) : null}
            </fieldset>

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
