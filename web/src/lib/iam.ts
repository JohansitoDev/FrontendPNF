/**
 * Lógica pura de Usuarios y Roles (U13): alcance legible, estado de una asignación, payloads y
 * validación de conveniencia. La API es la autoridad (permisos, segregación de funciones, vigencias).
 */
import { SCOPE_LABELS } from "./labels";

export type AssignmentScope = "institution" | "branch" | "department";

export const ASSIGNMENT_SCOPES: ReadonlyArray<{ value: AssignmentScope; label: string }> = [
  { value: "institution", label: "Toda la institución" },
  { value: "branch", label: "Una sede" },
  { value: "department", label: "Un departamento" },
];

export const USER_STATUS_LABELS: Record<string, string> = {
  active: "Activo",
  disabled: "Deshabilitado",
};

export interface AssignmentLike {
  scope_type: string;
  scope_id: string | null;
  valid_from: string;
  valid_to: string | null;
  revoked_at: string | null;
}

export type AssignmentState = "current" | "upcoming" | "expired" | "revoked";

export const ASSIGNMENT_STATE_LABELS: Record<AssignmentState, string> = {
  current: "Vigente",
  upcoming: "Aún no vigente",
  expired: "Vencida",
  revoked: "Revocada",
};

const DATE_PARTS = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santo_Domingo", year: "numeric", month: "2-digit", day: "2-digit" });

/** Fecha de hoy (`YYYY-MM-DD`) en America/Santo_Domingo. */
export function todayInSantoDomingo(now: Date = new Date()): string {
  const parts = Object.fromEntries(DATE_PARTS.formatToParts(now).map((p) => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

/** Estado de una asignación respecto a `today` (`YYYY-MM-DD`); la revocación manda sobre la vigencia. */
export function assignmentState(assignment: AssignmentLike, today: string): AssignmentState {
  if (assignment.revoked_at) return "revoked";
  if (assignment.valid_from > today) return "upcoming";
  if (assignment.valid_to && assignment.valid_to < today) return "expired";
  return "current";
}

/**
 * Alcance legible de una asignación: «Toda la institución», «Sede: …» o «Departamento: …». `names`
 * traduce los identificadores a nombres; si no se resuelve se indica sin mostrar el identificador.
 */
export function scopeText(scopeType: string, scopeId: string | null, names: ReadonlyMap<string, string>): string {
  if (scopeType === "institution") return SCOPE_LABELS.institution ?? "Toda la institución";
  const resolved = scopeId ? names.get(scopeId) : undefined;
  const label = scopeType === "branch" ? "Sede" : scopeType === "department" ? "Departamento" : (SCOPE_LABELS[scopeType] ?? scopeType);
  return `${label}: ${resolved ?? "no disponible"}`;
}

/** Vigencia legible: «Desde 2026-12-03», «Desde … hasta …» o «Sin fecha de fin». */
export function validityText(validFrom: string, validTo: string | null): string {
  return validTo ? `${validFrom} a ${validTo}` : `Desde ${validFrom}, sin fecha de fin`;
}

export interface AssignmentForm {
  roleId: string;
  scopeType: AssignmentScope;
  scopeId: string;
  validFrom: string;
  validTo: string;
}

export type AssignmentErrors = Partial<Record<"role_id" | "scope_id" | "valid_from" | "valid_to", string>>;

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** Validación de conveniencia del formulario de asignación (la API valida de nuevo). */
export function validateAssignment(form: AssignmentForm): AssignmentErrors {
  const errors: AssignmentErrors = {};
  if (!form.roleId) errors.role_id = "Seleccione un rol.";
  if (form.scopeType === "branch" && !form.scopeId) errors.scope_id = "Seleccione una sede.";
  if (form.scopeType === "department" && !form.scopeId) errors.scope_id = "Seleccione un departamento.";
  if (form.validFrom && !DATE_PATTERN.test(form.validFrom)) errors.valid_from = "Fecha no válida.";
  if (form.validTo && !DATE_PATTERN.test(form.validTo)) errors.valid_to = "Fecha no válida.";
  if (!errors.valid_from && !errors.valid_to && form.validFrom && form.validTo && form.validTo < form.validFrom) {
    errors.valid_to = "La fecha de fin no puede ser anterior a la de inicio.";
  }
  return errors;
}

/** Cuerpo del `POST /users/{id}/roles`: `scope_id` solo fuera del alcance institucional; fechas opcionales. */
export function buildAssignmentPayload(form: AssignmentForm): Record<string, string> {
  const payload: Record<string, string> = { role_id: form.roleId, scope_type: form.scopeType };
  if (form.scopeType !== "institution" && form.scopeId) payload.scope_id = form.scopeId;
  if (form.validFrom) payload.valid_from = form.validFrom;
  if (form.validTo) payload.valid_to = form.validTo;
  return payload;
}

/** Mismo formato que `ROLE_CODE_REGEX` de la API. */
export const ROLE_CODE_PATTERN = /^[A-Z0-9][A-Z0-9._-]{0,63}$/;
export const MIN_ROLE_PERMISSIONS = 1;
export const MAX_ROLE_PERMISSIONS = 200;

export interface RoleForm {
  code: string;
  name: string;
  description: string;
  permissions: readonly string[];
}

export type RoleErrors = Partial<Record<"code" | "name" | "description" | "permissions", string>>;

export function validateRole(form: RoleForm): RoleErrors {
  const errors: RoleErrors = {};
  const code = form.code.trim().toUpperCase();
  if (!code) errors.code = "El código es obligatorio.";
  else if (!ROLE_CODE_PATTERN.test(code)) {
    errors.code = "Use mayúsculas, dígitos, punto, guion o guion bajo (1 a 64 caracteres, empezando por letra o dígito).";
  }
  const name = form.name.trim();
  if (!name) errors.name = "El nombre es obligatorio.";
  else if (name.length > 200) errors.name = "Máximo 200 caracteres.";
  if (form.description.trim().length > 500) errors.description = "Máximo 500 caracteres.";
  if (form.permissions.length < MIN_ROLE_PERMISSIONS) errors.permissions = "Seleccione al menos un permiso.";
  else if (form.permissions.length > MAX_ROLE_PERMISSIONS) errors.permissions = `Seleccione como máximo ${MAX_ROLE_PERMISSIONS} permisos.`;
  return errors;
}

/** Cuerpo del `POST /roles`; la descripción vacía se omite y los permisos van sin duplicados. */
export function buildRolePayload(form: RoleForm): { code: string; name: string; description?: string; permissions: string[] } {
  const description = form.description.trim();
  return {
    code: form.code.trim().toUpperCase(),
    name: form.name.trim(),
    ...(description ? { description } : {}),
    permissions: [...new Set(form.permissions)].sort(),
  };
}

/** Texto del conteo de permisos de un rol («3 permisos»). */
export function permissionCountText(count: number): string {
  return count === 1 ? "1 permiso" : `${count} permisos`;
}

export interface EmployeeSummary {
  id: string;
  code: string;
  name: string;
}

/** Resumen (código y nombre) de un empleado de la API; sirve para resincronizar el vínculo tras un 412. */
export function toEmployeeSummary(record: { id: string; code: string; first_name: string; last_name: string }): EmployeeSummary {
  return { id: record.id, code: record.code, name: `${record.first_name} ${record.last_name}`.trim() };
}

/** Texto de una opción de empleado en el selector. */
export function employeeOptionLabel(employee: EmployeeSummary): string {
  return `${employee.code} · ${employee.name}`;
}
