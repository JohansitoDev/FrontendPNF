"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { Alert, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableCell, TableHead, TableRow } from "@/components/ui/table";
import { bffRequest } from "@/lib/client-api";
import { formatDateTime } from "@/lib/format";
import { ENTITY_STATUS_LABELS } from "@/lib/labels";
import { problemMessage, type Problem } from "@/lib/problem";
import {
  buildSettingsCreatePayload,
  buildSettingsPatchPayload,
  cellText,
  displayPercent,
  findSettingsResource,
  firstSettingsError,
  initialValues,
  settingsFieldErrors,
  validateSettingsForm,
  type FieldErrors,
  type FormValues,
  type SettingsField,
  type SettingsResource,
} from "@/lib/settings";
import type { SettingsRecord } from "@/lib/settings-data";

const SELECT_CLASS = "min-h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm disabled:opacity-60";

type Editing = { kind: "new" } | { kind: "edit"; id: string };

function cap(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Listado de un recurso de configuración con alta y edición en la misma pantalla (If-Match). */
export function ConfigManager({
  slug,
  items,
  hasMore,
  canManage,
  year,
}: {
  slug: string;
  items: SettingsRecord[];
  hasMore: boolean;
  canManage: boolean;
  /** Año actual (solo para el ejemplo de código; lo calcula el servidor). */
  year: number;
}) {
  const resource = findSettingsResource(slug) as SettingsResource;
  const router = useRouter();
  const [editing, setEditing] = useState<Editing | null>(null);
  const [values, setValues] = useState<FormValues>({});
  const [errors, setErrors] = useState<FieldErrors>({});
  const [problem, setProblem] = useState<Problem | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [focusField, setFocusField] = useState<{ name: string; n: number } | null>(null);
  const busy = useRef(false);

  const current = editing?.kind === "edit" ? items.find((i) => i.id === editing.id) : undefined;
  const isActive = current?.status === "active";
  const created = (word: string) => (resource.feminine ? word.replace(/o$/, "a") : word);

  useEffect(() => {
    if (focusField) document.getElementById(`cfg-${focusField.name}`)?.focus();
  }, [focusField]);

  function open(target: Editing, record?: SettingsRecord) {
    setEditing(target);
    setValues(initialValues(resource, record ?? null));
    if (record && resource.slug === "impuestos") {
      setValues((previous) => ({ ...previous, rate_percent: displayPercent(String(record.rate_percent ?? "")) }));
    }
    setErrors({});
    setProblem(null);
    setNotice(null);
    const first = resource.fields.find((f) => !(target.kind === "edit" && f.immutable));
    if (first) setFocusField((previous) => ({ name: first.name, n: (previous?.n ?? 0) + 1 }));
  }

  function close() {
    setEditing(null);
    setErrors({});
    setProblem(null);
  }

  function set(field: SettingsField, value: string) {
    const next = field.transform === "upper" ? value.toUpperCase() : field.transform === "lower" ? value.toLowerCase() : value;
    setValues((previous) => ({ ...previous, [field.name]: next }));
    if (errors[field.name]) setErrors((previous) => ({ ...previous, [field.name]: "" }));
  }

  function showErrors(found: FieldErrors) {
    setErrors(found);
    const first = firstSettingsError(resource, found);
    if (first) setFocusField((previous) => ({ name: first, n: (previous?.n ?? 0) + 1 }));
  }

  async function send(method: "POST" | "PATCH", body: Record<string, unknown>): Promise<boolean> {
    const mode = method === "POST" ? "create" : "edit";
    const path = method === "PATCH" && current ? `${resource.apiPath}/${encodeURIComponent(current.id)}` : resource.apiPath;
    const result = await bffRequest(method, path, { body, ...(method === "PATCH" && current ? { ifMatch: `"${current.version}"` } : {}) });
    if (result.ok) return true;
    const fieldErrors = settingsFieldErrors(resource, result.problem, mode);
    if (Object.keys(fieldErrors).length > 0) {
      showErrors(fieldErrors);
      if (result.problem.status === 422) return false;
    }
    setProblem(result.problem);
    return false;
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current || !editing) return;
    setNotice(null);
    setProblem(null);
    const mode = editing.kind === "new" ? "create" : "edit";
    const found = validateSettingsForm(resource, values, mode);
    if (Object.keys(found).length > 0) {
      showErrors(found);
      return;
    }
    setErrors({});
    let body: Record<string, unknown>;
    if (editing.kind === "edit" && current) {
      body = buildSettingsPatchPayload(resource, current, values);
      if (Object.keys(body).length === 0) {
        setNotice("No hay cambios que guardar.");
        return;
      }
    } else {
      body = buildSettingsCreatePayload(resource, values);
    }
    busy.current = true;
    setPending(true);
    try {
      if (await send(editing.kind === "new" ? "POST" : "PATCH", body)) {
        setNotice(`${cap(resource.singular)} ${editing.kind === "new" ? created("creado") : created("actualizado")}.`);
        close();
        router.refresh();
      }
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  async function toggleStatus() {
    setConfirming(false);
    if (busy.current || !current) return;
    busy.current = true;
    setPending(true);
    setNotice(null);
    setProblem(null);
    try {
      if (await send("PATCH", { status: isActive ? "inactive" : "active" })) {
        setNotice(`${cap(resource.singular)} ${isActive ? created("desactivado") : created("reactivado")}.`);
        close();
        router.refresh();
      }
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  const stale = problem?.type === "/problems/precondition-failed";
  const columns = resource.columns;

  return (
    <div className="space-y-4">
      <div aria-live="polite" role="status" className="empty:hidden">
        {notice ? (
          <Alert variant="success" data-testid="aviso-exito">
            <AlertTitle>{notice}</AlertTitle>
          </Alert>
        ) : null}
      </div>

      {canManage && !editing ? (
        <div>
          <Button onClick={() => open({ kind: "new" })} data-testid="boton-nuevo">
            <Plus aria-hidden="true" className="size-4" />
            Nuevo {resource.singular}
          </Button>
        </div>
      ) : null}

      {editing ? (
        <Card>
          <CardHeader>
            <h2 className="text-lg font-semibold">{editing.kind === "new" ? `Nuevo ${resource.singular}` : `Editar ${resource.singular}`}</h2>
          </CardHeader>
          <CardContent>
            <form onSubmit={(event) => void submit(event)} noValidate aria-busy={pending} className="max-w-2xl space-y-4" data-testid="formulario-configuracion">
              {resource.fields.map((field) => {
                if (editing.kind === "edit" && field.immutable) {
                  return (
                    <div key={field.name}>
                      <p className="text-sm font-medium">{field.label}</p>
                      <p className="text-sm" data-testid={`valor-${field.name}`}>
                        {resource.slug === "impuestos" && field.name === "rate_percent" ? `${values[field.name]} %` : values[field.name] || "—"}
                      </p>
                      <p className="text-xs text-muted-foreground">No se puede cambiar.</p>
                    </div>
                  );
                }
                return <Control key={field.name} field={field} value={values[field.name] ?? ""} error={errors[field.name]} disabled={pending} onChange={(v) => set(field, v)} />;
              })}

              <div aria-live="assertive" role="status" className="empty:hidden">
                {problem ? (
                  <Alert variant="destructive" role="alert" data-testid="error-formulario">
                    <AlertTitle>{editing.kind === "new" ? "No se pudo crear." : "No se pudo guardar."}</AlertTitle>
                    <p>{problemMessage(problem)}</p>
                    {problem.correlationId ? <p className="mt-1 text-xs">Referencia de soporte: {problem.correlationId}</p> : null}
                    {stale ? (
                      <Button
                        variant="outline"
                        className="mt-2"
                        onClick={() => {
                          close();
                          router.refresh();
                        }}
                      >
                        Cargar la versión vigente
                      </Button>
                    ) : null}
                  </Alert>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <Button type="submit" disabled={pending} data-testid="guardar">
                  {pending ? "Guardando…" : editing.kind === "new" ? `Crear ${resource.singular}` : "Guardar cambios"}
                </Button>
                <Button variant="outline" onClick={close} disabled={pending}>
                  Cancelar
                </Button>
                {editing.kind === "edit" && current && resource.hasStatus ? (
                  <Button variant={isActive ? "destructive" : "outline"} className="ml-auto" disabled={pending} onClick={() => setConfirming(true)}>
                    {isActive ? "Desactivar" : "Reactivar"}
                  </Button>
                ) : null}
              </div>
            </form>
            <ConfirmDialog
              open={confirming}
              title={`¿${isActive ? "Desactivar" : "Reactivar"} ${resource.feminine ? "esta" : "este"} ${resource.singular}?`}
              confirmLabel={isActive ? "Desactivar" : "Reactivar"}
              onConfirm={() => void toggleStatus()}
              onCancel={() => setConfirming(false)}
            >
              <p>
                {isActive
                  ? `${cap(resource.singular)} deja de aplicarse a nuevos registros; no se elimina y puede reactivarse si no se solapa con otra vigencia. El cambio queda auditado.`
                  : `${cap(resource.singular)} vuelve a aplicarse. El cambio queda auditado.`}
              </p>
            </ConfirmDialog>
          </CardContent>
        </Card>
      ) : null}

      {items.length === 0 ? (
        <div role="status" className="rounded-md border border-border bg-muted p-4 text-sm" data-testid="sin-resultados">
          <p className="font-semibold">No hay {resource.title.toLowerCase()} configurados todavía.</p>
          <p>El sistema no trae valores por defecto.{canManage ? ` Use «Nuevo ${resource.singular}».` : " Solicite a un administrador que los configure."}</p>
        </div>
      ) : (
        <>
          <Table>
            <caption className="sr-only">{resource.title}</caption>
            <thead role="rowgroup">
              <TableRow>
                {columns.map((c) => (
                  <TableHead key={c.name}>{c.label}</TableHead>
                ))}
                {resource.hasStatus ? <TableHead>Estado</TableHead> : null}
                <TableHead>Actualizado</TableHead>
                {canManage ? <TableHead>Acciones</TableHead> : null}
              </TableRow>
            </thead>
            <tbody role="rowgroup">
              {items.map((item) => (
                <TableRow key={item.id} data-testid={`fila-${String(item.code ?? item.scope)}-${String(item.valid_from ?? "")}`}>
                  {columns.map((c, index) => (
                    <TableCell key={c.name} label={c.label} className={index === 0 ? "font-mono" : undefined}>
                      {cellText(resource, c.name, item, year)}
                    </TableCell>
                  ))}
                  {resource.hasStatus ? (
                    <TableCell label="Estado">
                      <Badge variant={item.status === "active" ? "success" : "default"}>{ENTITY_STATUS_LABELS[String(item.status)] ?? String(item.status)}</Badge>
                    </TableCell>
                  ) : null}
                  <TableCell label="Actualizado">{formatDateTime(String(item.updated_at ?? ""))}</TableCell>
                  {canManage ? (
                    <TableCell label="Acciones">
                      <Button variant="outline" onClick={() => open({ kind: "edit", id: item.id }, item)} aria-label={`Editar ${String(item.code ?? item.scope)}`}>
                        Editar
                      </Button>
                    </TableCell>
                  ) : null}
                </TableRow>
              ))}
            </tbody>
          </Table>
          {hasMore ? <p className="text-sm text-muted-foreground">Se muestran los primeros 100 registros.</p> : null}
        </>
      )}
    </div>
  );
}

function Control({
  field,
  value,
  error,
  disabled,
  onChange,
}: {
  field: SettingsField;
  value: string;
  error: string | undefined;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  const id = `cfg-${field.name}`;
  const helpId = `${id}-ayuda`;
  const errorId = `${id}-error`;
  const describedBy = [field.help ? helpId : null, error ? errorId : null].filter(Boolean).join(" ") || undefined;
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
      {field.kind === "select" ? (
        <select {...common} className={SELECT_CLASS} onChange={(e) => onChange(e.target.value)}>
          <option value="">Seleccione…</option>
          {field.options?.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      ) : (
        <Input
          {...common}
          type={field.kind === "date" ? "date" : "text"}
          inputMode={field.kind === "integer" ? "numeric" : undefined}
          maxLength={field.maxLength}
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
      {field.help ? (
        <p id={helpId} className="text-xs text-muted-foreground">
          {field.help}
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
