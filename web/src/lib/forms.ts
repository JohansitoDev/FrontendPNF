/**
 * Lógica pura de los formularios de administración (U12): valores, validación de conveniencia,
 * payloads de POST/PATCH y mapeo de errores de la API a campos. La API es la autoridad: esta
 * validación solo ahorra viajes y da mensajes inmediatos.
 */
import type { ResourceDef } from "./admin-resources";
import type { Problem } from "./problem";

export type FormValues = Record<string, string>;
export type FieldErrors = Record<string, string>;

/** Mismo formato que `CODE_REGEX` de la API. */
export const CODE_PATTERN = /^[A-Z0-9][A-Z0-9._-]{0,31}$/;
const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** Valores iniciales del formulario a partir de un registro de la API (`null` = vacío). */
export function initialValues(def: ResourceDef, record?: Record<string, unknown> | null, defaults: FormValues = {}): FormValues {
  const values: FormValues = {};
  for (const field of def.fields) {
    const raw = record?.[field.name];
    values[field.name] = typeof raw === "string" ? raw : (defaults[field.name] ?? "");
  }
  return values;
}

function clean(value: string | undefined, isCode: boolean | undefined): string {
  const trimmed = (value ?? "").trim();
  return isCode ? trimmed.toUpperCase() : trimmed;
}

/** Validación de conveniencia antes de enviar. Devuelve un mensaje por campo (vacío = válido). */
export function validateForm(def: ResourceDef, values: FormValues, mode: "create" | "edit"): FieldErrors {
  const errors: FieldErrors = {};
  for (const field of def.fields) {
    if (mode === "edit" && field.immutable) continue;
    const value = clean(values[field.name], field.isCode);
    if (!value) {
      if (field.required) errors[field.name] = field.kind === "select" ? `Seleccione ${field.label.toLowerCase()}.` : `${field.label} es obligatorio.`;
      continue;
    }
    if (field.isCode && !CODE_PATTERN.test(value)) {
      errors[field.name] = "Use mayúsculas, dígitos, punto, guion o guion bajo (1 a 32 caracteres, empezando por letra o dígito).";
    } else if (field.maxLength && value.length > field.maxLength) {
      errors[field.name] = `Máximo ${field.maxLength} caracteres.`;
    } else if (field.kind === "email" && !EMAIL_PATTERN.test(value)) {
      errors[field.name] = "Correo electrónico no válido.";
    }
  }
  return errors;
}

/** Cuerpo del POST: todos los campos con valor; los opcionales vacíos se omiten. */
export function buildCreatePayload(def: ResourceDef, values: FormValues): Record<string, string> {
  const payload: Record<string, string> = {};
  for (const field of def.fields) {
    const value = clean(values[field.name], field.isCode);
    if (value) payload[field.name] = value;
  }
  return payload;
}

/**
 * Cuerpo del PATCH: solo los campos editables que cambiaron. Un campo opcional vaciado se envía
 * como `null` (borra la descripción o convierte en raíz). Sin cambios devuelve `{}`.
 */
export function buildPatchPayload(
  def: ResourceDef,
  original: Record<string, unknown>,
  values: FormValues,
): Record<string, string | null> {
  const payload: Record<string, string | null> = {};
  for (const field of def.fields) {
    if (field.immutable) continue;
    const before = typeof original[field.name] === "string" ? (original[field.name] as string) : "";
    const after = clean(values[field.name], field.isCode);
    if (after === before) continue;
    if (after === "") {
      if (!field.required) payload[field.name] = null;
    } else {
      payload[field.name] = after;
    }
  }
  return payload;
}

/** Último segmento de la ruta de un error de validación (`body.name` → `name`). */
function fieldOf(path: string): string {
  return path.split(".").pop() ?? path;
}

const TYPE_TO_FIELD: Record<string, string> = {
  "/problems/duplicate-code": "code",
  "/problems/duplicate-name": "name",
  "/problems/duplicate-symbol": "symbol",
  "/problems/duplicate-external-id": "external_id",
};

const TYPE_TO_MESSAGE: Record<string, string> = {
  "/problems/duplicate-code": "Ya existe un registro con ese código.",
  "/problems/duplicate-name": "Ya existe un registro con ese nombre en el mismo ámbito.",
  "/problems/duplicate-symbol": "Ya existe una unidad con ese símbolo.",
  "/problems/duplicate-external-id": "Ya existe un empleado con esa referencia externa.",
  "/problems/hierarchy-cycle": "El cambio de padre generaría un ciclo en la jerarquía.",
  "/problems/invalid-reference": "La referencia seleccionada no es válida.",
};

/**
 * Errores por campo a partir de un Problem Details: los `errors[]` de validación (422) y los
 * conflictos conocidos (409 duplicados, ciclo y referencia no válida) asociados a su campo.
 */
export function fieldErrorsFromProblem(
  def: ResourceDef,
  problem: Problem,
  mode: "create" | "edit" = "edit",
  values: FormValues = {},
): FieldErrors {
  const known = new Set(def.fields.map((f) => f.name));
  const errors: FieldErrors = {};
  for (const item of problem.errors) {
    const name = fieldOf(item.field);
    if (known.has(name) && !errors[name]) errors[name] = item.message;
  }
  const byType = TYPE_TO_FIELD[problem.type];
  if (byType && known.has(byType)) errors[byType] ??= TYPE_TO_MESSAGE[problem.type] ?? problem.detail;
  if (problem.type === "/problems/hierarchy-cycle" && known.has("parent_id")) {
    errors.parent_id ??= TYPE_TO_MESSAGE[problem.type] ?? "";
  }
  if (problem.type === "/problems/invalid-reference") {
    // La API no dice qué referencia falló: se señala el padre si se eligió uno; si no, la sede o la marca.
    const parent = known.has("parent_id") && (values.parent_id || mode === "edit") ? "parent_id" : null;
    const required = def.fields.find((f) => f.kind === "select" && f.immutable)?.name;
    const target = parent ?? (mode === "create" ? required : undefined) ?? (known.has("parent_id") ? "parent_id" : undefined);
    if (target) errors[target] ??= TYPE_TO_MESSAGE[problem.type] ?? "";
  }
  return errors;
}

/** Primer campo con error en el orden del formulario (para llevar el foco). */
export function firstErrorField(def: ResourceDef, errors: FieldErrors): string | null {
  for (const field of def.fields) if (errors[field.name]) return field.name;
  return null;
}

/** Texto de ETag para `If-Match` a partir de la versión (formato de la API: `"N"`). */
export function etagForVersion(version: number): string {
  return `"${version}"`;
}
