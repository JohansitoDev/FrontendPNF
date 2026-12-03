"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { Alert, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { basePathOf, type FieldDef, type Option, type ResourceDef } from "@/lib/admin-resources";
import {
  buildCreatePayload,
  buildPatchPayload,
  etagForVersion,
  fieldErrorsFromProblem,
  firstErrorField,
  initialValues,
  validateForm,
  type FieldErrors,
  type FormValues,
} from "@/lib/forms";
import { ENTITY_STATUS_LABELS } from "@/lib/labels";
import { bffRequest } from "@/lib/client-api";
import { networkProblem, problemMessage, readProblem, type Problem } from "@/lib/problem";

type StoredRecord = Record<string, unknown> & { id: string; status: string; version: number };

const SELECT_CLASS =
  "min-h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm disabled:opacity-60";

interface Props {
  def: ResourceDef;
  mode: "create" | "edit";
  record?: StoredRecord;
  etag?: string;
  /** Opciones de los `<select>` por `optionsKey`. */
  options: Record<string, Option[]>;
  /** Claves cuyas opciones se recortaron a las primeras 100 de la API. */
  truncated: Record<string, boolean>;
  /** Valores iniciales al crear (p. ej. el rubro padre elegido en el listado). */
  defaults?: FormValues;
  canUpdate: boolean;
  /** Mostrar el aviso de «registro creado» (viene del redireccionamiento tras crear). */
  created?: boolean;
}

export function ResourceEditor({ def, mode, record, etag, options, truncated, defaults, canUpdate, created }: Props) {
  const router = useRouter();
  const base = basePathOf(def);
  const [current, setCurrent] = useState<StoredRecord | undefined>(record);
  const [currentEtag, setCurrentEtag] = useState(etag ?? (record ? etagForVersion(record.version) : ""));
  const [values, setValues] = useState<FormValues>(() => initialValues(def, record, defaults));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [problem, setProblem] = useState<Problem | null>(null);
  const [notice, setNotice] = useState<string | null>(created ? `${cap(def.singular)} ${def.feminine ? "creada" : "creado"}.` : null);
  const [pending, setPending] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [focusField, setFocusField] = useState<{ name: string; n: number } | null>(null);
  const busy = useRef(false);
  // Alta: opciones dependientes de otro campo (padres de la sede elegida), cargadas al elegirla.
  const [remote, setRemote] = useState<Record<string, { dependsValue: string; options: Option[]; truncated: boolean }>>({});

  // Valor de la dependencia (sede) cuyo último intento de carga falló, por campo.
  const [remoteFailed, setRemoteFailed] = useState<Record<string, string>>({});

  useEffect(() => {
    if (mode !== "create") return;
    const controller = new AbortController();
    for (const field of def.fields) {
      if (!field.dependsOn || !field.optionsKey) continue;
      const dependsValue = values[field.dependsOn] ?? "";
      if (!dependsValue || remote[field.name]?.dependsValue === dependsValue || remoteFailed[field.name] === dependsValue) continue;
      const query = new URLSearchParams({ [field.dependsOn]: dependsValue, status: "active", limit: "100" });
      void bffRequest("GET", `${def.apiPath}?${query}`, { signal: controller.signal }).then(async (result) => {
        if (controller.signal.aborted) return;
        if (!result.ok) {
          // 401 ya llevó al inicio de sesión; cualquier otro fallo se avisa junto al campo.
          setRemoteFailed((previous) => ({ ...previous, [field.name]: dependsValue }));
          return;
        }
        const page = (await result.response.json()) as { items: Array<{ id: string; code: string; name: string; branch_id?: string }>; next_cursor?: string | null };
        setRemoteFailed((previous) => ({ ...previous, [field.name]: "" }));
        setRemote((previous) => ({
          ...previous,
          [field.name]: {
            dependsValue,
            options: page.items.map((i) => ({ value: i.id, label: `${i.code} · ${i.name}`, ...(i.branch_id ? { group: i.branch_id } : {}) })),
            truncated: Boolean(page.next_cursor),
          },
        }));
      });
    }
    return () => controller.abort();
  }, [mode, def, values, remote, remoteFailed]);

  useEffect(() => {
    if (focusField) document.getElementById(`campo-${focusField.name}`)?.focus();
  }, [focusField]);

  const editing = mode === "edit";
  const readOnly = editing && !canUpdate;
  const isActive = current?.status === "active";
  const verb = (word: string) => (def.feminine ? word.replace(/o$/, "a") : word);

  function set(name: string, value: string) {
    setValues((previous) => ({ ...previous, [name]: value }));
    if (errors[name]) setErrors((previous) => ({ ...previous, [name]: "" }));
  }

  function goToLogin() {
    const login = new URL("/auth/login", window.location.origin);
    login.searchParams.set("returnTo", window.location.pathname);
    window.location.assign(login);
  }

  function showFieldErrors(found: FieldErrors) {
    setErrors(found);
    const first = firstErrorField(def, found);
    if (first) setFocusField((previous) => ({ name: first, n: (previous?.n ?? 0) + 1 }));
  }

  /** Envía POST/PATCH con el patrón del BFF (CSRF, If-Match); devuelve la respuesta o `null` si ya se trató. */
  async function request(method: "POST" | "PATCH", body: Record<string, unknown>): Promise<Response | null> {
    const url = `/bff/api/${def.apiPath}${method === "PATCH" && current ? `/${encodeURIComponent(current.id)}` : ""}`;
    const headers: Record<string, string> = { "Content-Type": "application/json", "X-SIGAP-CSRF": "1" };
    if (method === "PATCH") headers["If-Match"] = currentEtag;
    try {
      const response = await fetch(url, { method, headers, body: JSON.stringify(body) });
      if (response.status === 401) {
        goToLogin();
        return null;
      }
      return response;
    } catch {
      setProblem(networkProblem());
      return null;
    }
  }

  async function handleFailure(response: Response) {
    const found = await readProblem(response);
    const fieldErrors = fieldErrorsFromProblem(def, found, mode, values);
    if (Object.keys(fieldErrors).length > 0) {
      showFieldErrors(fieldErrors);
      // Un 422 de validación se explica solo con los campos; un conflicto además lleva alerta general.
      if (found.status === 422) return;
    }
    setProblem(found);
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current || pending || readOnly) return;
    setNotice(null);
    setProblem(null);
    const found = validateForm(def, values, mode);
    if (Object.keys(found).length > 0) {
      showFieldErrors(found);
      return;
    }
    setErrors({});
    if (editing && current) {
      const patch = buildPatchPayload(def, current, values);
      if (Object.keys(patch).length === 0) {
        setNotice("No hay cambios que guardar.");
        return;
      }
      busy.current = true;
      setPending(true);
      try {
        const response = await request("PATCH", patch);
        if (!response) return;
        if (response.ok) {
          applySaved((await response.json()) as StoredRecord, response, "Cambios guardados.");
        } else {
          await handleFailure(response);
        }
      } finally {
        busy.current = false;
        setPending(false);
      }
      return;
    }
    busy.current = true;
    setPending(true);
    let navigating = false;
    try {
      const response = await request("POST", buildCreatePayload(def, values));
      if (!response) return;
      if (response.ok) {
        const newRecord = (await response.json()) as { id: string };
        navigating = true; // el botón sigue deshabilitado hasta que la navegación reemplace la pantalla
        router.push(`${base}/${newRecord.id}?creado=1`);
        return;
      }
      await handleFailure(response);
    } finally {
      if (!navigating) {
        busy.current = false;
        setPending(false);
      }
    }
  }

  function applySaved(saved: StoredRecord, response: Response, message: string) {
    setCurrent(saved);
    setCurrentEtag(response.headers.get("etag") ?? etagForVersion(saved.version));
    setValues(initialValues(def, saved));
    setNotice(message);
    router.refresh(); // actualiza el encabezado y los datos de la página del servidor
  }

  async function toggleStatus() {
    setConfirming(false);
    if (busy.current || !current) return;
    busy.current = true;
    setPending(true);
    setNotice(null);
    setProblem(null);
    const next = isActive ? "inactive" : "active";
    try {
      const response = await request("PATCH", { status: next });
      if (!response) return;
      if (response.ok) {
        applySaved((await response.json()) as StoredRecord, response, `${cap(def.singular)} ${isActive ? verb("desactivado") : verb("reactivado")}.`);
      } else {
        await handleFailure(response);
      }
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  /** Tras un 412: vuelve a leer el registro vigente (y su ETag) y descarta los cambios locales. */
  async function reload() {
    if (!current || busy.current) return;
    busy.current = true;
    setPending(true);
    try {
      const response = await fetch(`/bff/api/${def.apiPath}/${encodeURIComponent(current.id)}`, { headers: { "X-SIGAP-CSRF": "1" } });
      if (response.status === 401) return goToLogin();
      if (!response.ok) {
        setProblem(await readProblem(response));
        return;
      }
      applySaved((await response.json()) as StoredRecord, response, "Se cargó la versión vigente del registro.");
      setProblem(null);
      setErrors({});
    } catch {
      setProblem(networkProblem());
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  const stale = problem?.type === "/problems/precondition-failed";

  const header = (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-lg font-semibold">{editing ? "Datos" : def.newLabel}</h2>
      {editing && current ? (
        <Badge variant={isActive ? "success" : "default"} data-testid="estado-registro">
          {ENTITY_STATUS_LABELS[current.status] ?? current.status}
        </Badge>
      ) : null}
    </div>
  );

  if (readOnly && current) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{cap(def.singular)}</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-[12rem_1fr]" data-testid="solo-lectura">
            {def.fields.map((field) => (
              <div key={field.name} className="contents">
                <dt className="font-medium">{field.label}</dt>
                <dd>{displayValue(field, current, options) || "—"}</dd>
              </div>
            ))}
            <dt className="font-medium">Estado</dt>
            <dd>{ENTITY_STATUS_LABELS[current.status] ?? current.status}</dd>
          </dl>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>{header}</CardHeader>
      <CardContent>
        <div aria-live="polite" role="status" className="mb-4 empty:hidden">
          {notice ? (
            <Alert variant="success" data-testid="aviso-exito">
              <AlertTitle>{notice}</AlertTitle>
            </Alert>
          ) : null}
        </div>
        <form onSubmit={(event) => void submit(event)} noValidate className="max-w-2xl space-y-4" aria-busy={pending}>
          {def.fields.map((field) => {
            if (editing && field.immutable) {
              return (
                <div key={field.name}>
                  <p className="text-sm font-medium">{field.label}</p>
                  <p className="text-sm" data-testid={`valor-${field.name}`}>
                    {current ? displayValue(field, current, options) || "—" : ""}
                  </p>
                  <p className="text-xs text-muted-foreground">No se puede cambiar.</p>
                </div>
              );
            }
            return (
              <FieldControl
                key={field.name}
                field={field}
                value={values[field.name] ?? ""}
                error={errors[field.name]}
                disabled={pending}
                options={fieldOptions(field, options, values, current, remote[field.name])}
                warning={field.dependsOn && remoteFailed[field.name] && remoteFailed[field.name] === values[field.dependsOn] ? "No se pudieron cargar las opciones de esta sede. Cambie de sede e intente de nuevo." : undefined}
                truncated={Boolean(remote[field.name]?.dependsValue === values[field.dependsOn ?? ""] ? remote[field.name]?.truncated : field.optionsKey && truncated[field.optionsKey])}
                onChange={(value) => set(field.name, field.isCode ? value.toUpperCase() : value)}
              />
            );
          })}

          <div aria-live="assertive" role="status" className="empty:hidden">
            {problem ? (
              <Alert variant="destructive" role="alert" data-testid="error-formulario">
                <AlertTitle>{editing ? "No se pudo guardar." : "No se pudo crear."}</AlertTitle>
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

          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={pending}>
              {pending ? "Guardando…" : editing ? "Guardar cambios" : `Crear ${def.singular}`}
            </Button>
            <Link href={base} className="text-sm text-primary underline underline-offset-2">
              {editing ? "Volver al listado" : "Cancelar"}
            </Link>
            {editing && current ? (
              <Button
                variant={isActive ? "destructive" : "outline"}
                className="ml-auto"
                disabled={pending}
                onClick={() => setConfirming(true)}
              >
                {isActive ? "Desactivar" : "Reactivar"}
              </Button>
            ) : null}
          </div>
        </form>
        <ConfirmDialog
          open={confirming}
          title={isActive ? `¿Desactivar ${def.feminine ? "esta" : "este"} ${def.singular}?` : `¿Reactivar ${def.feminine ? "esta" : "este"} ${def.singular}?`}
          confirmLabel={isActive ? "Desactivar" : "Reactivar"}
          onConfirm={() => void toggleStatus()}
          onCancel={() => setConfirming(false)}
        >
          <p>
            {isActive
              ? `${cap(def.singular)} deja de ofrecerse para nuevos registros; no se elimina y puede reactivarse después. El cambio queda auditado.`
              : `${cap(def.singular)} vuelve a estar disponible. El cambio queda auditado.`}
          </p>
        </ConfirmDialog>
      </CardContent>
    </Card>
  );
}

function cap(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Opciones del `<select>` de un campo: filtradas por sede y sin el propio registro como padre. */
function fieldOptions(
  field: FieldDef,
  options: Record<string, Option[]>,
  values: FormValues,
  current?: StoredRecord,
  remote?: { dependsValue: string; options: Option[] },
): Option[] {
  if (!field.optionsKey) return [];
  let list = options[field.optionsKey] ?? [];
  if (field.dependsOn && !current) {
    // Alta: las opciones salen de la sede elegida (se piden a la API; hasta entonces, ninguna).
    const dependsValue = values[field.dependsOn] ?? "";
    return dependsValue && remote?.dependsValue === dependsValue ? remote.options : [];
  }
  if (field.dependsOn) {
    const group = current ? String(current[field.dependsOn] ?? "") : (values[field.dependsOn] ?? "");
    list = group ? list.filter((o) => o.group === group) : [];
  }
  return current && field.name === "parent_id" ? list.filter((o) => o.value !== current.id) : list;
}

function displayValue(field: FieldDef, record: StoredRecord, options: Record<string, Option[]>): string {
  const raw = record[field.name];
  if (typeof raw !== "string" || !raw) return "";
  if (field.kind === "select" && field.optionsKey) return options[field.optionsKey]?.find((o) => o.value === raw)?.label ?? raw;
  return raw;
}

function FieldControl({
  field,
  value,
  error,
  disabled,
  options,
  truncated,
  warning,
  onChange,
}: {
  field: FieldDef;
  value: string;
  error: string | undefined;
  disabled: boolean;
  options: Option[];
  truncated: boolean;
  warning?: string | undefined;
  onChange: (value: string) => void;
}) {
  const id = `campo-${field.name}`;
  const helpId = `${id}-ayuda`;
  const errorId = `${id}-error`;
  const hint = [field.help, truncated ? "Se listan las primeras 100 opciones activas." : null, warning ?? null].filter(Boolean).join(" ");
  const describedBy = [hint ? helpId : null, error ? errorId : null].filter(Boolean).join(" ") || undefined;
  const common = {
    id,
    name: field.name,
    value,
    disabled,
    "aria-required": field.required ? (true as const) : undefined,
    "aria-invalid": error ? (true as const) : undefined,
    "aria-describedby": describedBy,
  };
  return (
    <div>
      <Label htmlFor={id}>
        {field.label}
        {field.required ? " (obligatorio)" : ""}
      </Label>
      {field.kind === "textarea" ? (
        <Textarea {...common} maxLength={field.maxLength} onChange={(e) => onChange(e.target.value)} />
      ) : field.kind === "select" ? (
        <select {...common} className={SELECT_CLASS} onChange={(e) => onChange(e.target.value)}>
          <option value="">{field.emptyLabel ?? "Seleccione…"}</option>
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      ) : (
        <Input
          {...common}
          type={field.kind === "email" ? "email" : "text"}
          maxLength={field.maxLength}
          autoComplete="off"
          spellCheck={field.isCode ? false : undefined}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
      {hint ? (
        <p id={helpId} className="text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
