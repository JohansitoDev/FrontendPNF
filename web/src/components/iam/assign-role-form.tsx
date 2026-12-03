"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { ProblemAlert, SELECT_CLASS } from "@/components/iam/problem-alert";
import { Alert, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { bffRequest, fieldErrorMap } from "@/lib/client-api";
import { ASSIGNMENT_SCOPES, buildAssignmentPayload, validateAssignment, type AssignmentErrors, type AssignmentForm, type AssignmentScope } from "@/lib/iam";
import type { Problem } from "@/lib/problem";

interface Opt {
  value: string;
  label: string;
}

const EMPTY: AssignmentForm = { roleId: "", scopeType: "institution", scopeId: "", validFrom: "", validTo: "" };
const FIELD_IDS = { role_id: "asignar-rol", scope_id: "asignar-alcance-id", valid_from: "asignar-desde", valid_to: "asignar-hasta" } as const;

/** Formulario para asignar un rol a un usuario (alcance institución, sede o departamento y vigencia opcional). */
export function AssignRoleForm({ userId, roles, branches, departments, truncated }: { userId: string; roles: Opt[]; branches: Opt[]; departments: Opt[]; truncated: boolean }) {
  const router = useRouter();
  const [form, setForm] = useState<AssignmentForm>(EMPTY);
  const [errors, setErrors] = useState<AssignmentErrors>({});
  const [problem, setProblem] = useState<Problem | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const [focusRequest, setFocusRequest] = useState<{ id: string; n: number } | null>(null);

  // El foco se mueve cuando los campos ya no están deshabilitados (tras la petición).
  useEffect(() => {
    if (focusRequest && !pending) document.getElementById(focusRequest.id)?.focus();
  }, [focusRequest, pending]);

  function set<K extends keyof AssignmentForm>(key: K, value: AssignmentForm[K]) {
    setForm((previous) => ({ ...previous, [key]: value, ...(key === "scopeType" ? { scopeId: "" } : {}) }));
  }

  function focusFirst(found: AssignmentErrors) {
    const first = (["role_id", "scope_id", "valid_from", "valid_to"] as const).find((k) => found[k]);
    if (first) setFocusRequest((previous) => ({ id: FIELD_IDS[first], n: (previous?.n ?? 0) + 1 }));
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy.current) return;
    setNotice(null);
    setProblem(null);
    const found = validateAssignment(form);
    setErrors(found);
    if (Object.keys(found).length > 0) {
      focusFirst(found);
      return;
    }
    busy.current = true;
    setPending(true);
    try {
      const result = await bffRequest("POST", `users/${encodeURIComponent(userId)}/roles`, { body: buildAssignmentPayload(form) });
      if (!result.ok) {
        const server = fieldErrorMap(result.problem, ["role_id", "scope_id", "valid_from", "valid_to"]) as AssignmentErrors;
        setErrors(server);
        if (Object.keys(server).length > 0) focusFirst(server);
        if (result.problem.status !== 422 || Object.keys(server).length === 0) setProblem(result.problem);
        return;
      }
      setForm(EMPTY);
      setNotice("Rol asignado.");
      router.refresh();
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  const scopeOptions = form.scopeType === "branch" ? branches : departments;
  const roleHint = roles.length === 0 ? "No hay roles activos. Cree uno en Roles." : undefined;

  return (
    <form onSubmit={(e) => void submit(e)} noValidate aria-labelledby="titulo-asignar" aria-busy={pending} className="max-w-2xl space-y-4" data-testid="form-asignar">
      <h3 id="titulo-asignar" className="text-base font-semibold">
        Asignar un rol
      </h3>
      <div aria-live="polite" role="status" className="empty:hidden">
        {notice ? (
          <Alert variant="success" data-testid="aviso-exito">
            <AlertTitle>{notice}</AlertTitle>
          </Alert>
        ) : null}
      </div>
      <div>
        <Label htmlFor={FIELD_IDS.role_id}>Rol (obligatorio)</Label>
        <select
          id={FIELD_IDS.role_id}
          className={SELECT_CLASS}
          value={form.roleId}
          disabled={pending}
          aria-required="true"
          aria-invalid={errors.role_id ? true : undefined}
          aria-describedby={errors.role_id ? "asignar-rol-error" : undefined}
          onChange={(e) => set("roleId", e.target.value)}
        >
          <option value="">Seleccione un rol</option>
          {roles.map((r) => (
            <option key={r.value} value={r.value}>
              {r.label}
            </option>
          ))}
        </select>
        {roleHint ? <p className="text-xs text-muted-foreground">{roleHint}</p> : null}
        {errors.role_id ? (
          <p id="asignar-rol-error" className="text-sm text-destructive">
            {errors.role_id}
          </p>
        ) : null}
      </div>
      <div>
        <Label htmlFor="asignar-alcance">Alcance</Label>
        <select id="asignar-alcance" className={SELECT_CLASS} value={form.scopeType} disabled={pending} onChange={(e) => set("scopeType", e.target.value as AssignmentScope)}>
          {ASSIGNMENT_SCOPES.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
      </div>
      {form.scopeType !== "institution" ? (
        <div>
          <Label htmlFor={FIELD_IDS.scope_id}>{form.scopeType === "branch" ? "Sede (obligatorio)" : "Departamento (obligatorio)"}</Label>
          <select
            id={FIELD_IDS.scope_id}
            className={SELECT_CLASS}
            value={form.scopeId}
            disabled={pending}
            aria-required="true"
            aria-invalid={errors.scope_id ? true : undefined}
            aria-describedby={[errors.scope_id ? "asignar-alcance-id-error" : null, truncated ? "asignar-alcance-ayuda" : null].filter(Boolean).join(" ") || undefined}
            onChange={(e) => set("scopeId", e.target.value)}
          >
            <option value="">{form.scopeType === "branch" ? "Seleccione una sede" : "Seleccione un departamento"}</option>
            {scopeOptions.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          {truncated ? (
            <p id="asignar-alcance-ayuda" className="text-xs text-muted-foreground">
              Se listan las primeras 100 opciones activas.
            </p>
          ) : null}
          {errors.scope_id ? (
            <p id="asignar-alcance-id-error" className="text-sm text-destructive">
              {errors.scope_id}
            </p>
          ) : null}
        </div>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor={FIELD_IDS.valid_from}>Vigente desde (opcional)</Label>
          <Input id={FIELD_IDS.valid_from} type="date" value={form.validFrom} disabled={pending} aria-describedby="asignar-desde-ayuda" aria-invalid={errors.valid_from ? true : undefined} onChange={(e) => set("validFrom", e.target.value)} />
          <p id="asignar-desde-ayuda" className="text-xs text-muted-foreground">
            Si se omite, desde hoy.
          </p>
          {errors.valid_from ? <p className="text-sm text-destructive">{errors.valid_from}</p> : null}
        </div>
        <div>
          <Label htmlFor={FIELD_IDS.valid_to}>Vigente hasta (opcional)</Label>
          <Input id={FIELD_IDS.valid_to} type="date" value={form.validTo} disabled={pending} aria-invalid={errors.valid_to ? true : undefined} aria-describedby={errors.valid_to ? "asignar-hasta-error" : undefined} onChange={(e) => set("validTo", e.target.value)} />
          {errors.valid_to ? (
            <p id="asignar-hasta-error" className="text-sm text-destructive">
              {errors.valid_to}
            </p>
          ) : null}
        </div>
      </div>
      {problem ? <ProblemAlert title="No se pudo asignar el rol." problem={problem} /> : null}
      <Button type="submit" disabled={pending}>
        {pending ? "Asignando…" : "Asignar rol"}
      </Button>
    </form>
  );
}
