/**
 * Configuración compartida (fase 02, U1): definición declarativa de los recursos, validación de
 * conveniencia, payloads y mapeo de errores. La API es la autoridad (valida, autoriza y audita);
 * aquí solo se ahorra un viaje y se dan mensajes inmediatos. Los valores (prefijos, monedas,
 * tasas, redondeo) no tienen defecto: deben salir de una fuente oficial validada (docs/10, D20).
 */
import type { Problem } from "./problem";

export const OFFICIAL_SOURCE_WARNING =
  "Los valores de esta sección deben provenir de una fuente oficial validada por la institución. El sistema no trae valores por defecto y cada cambio queda auditado.";

export type SettingsKind = "text" | "select" | "date" | "integer";

export interface SettingsOption {
  value: string;
  label: string;
}

export interface SettingsField {
  /** Nombre del campo en la API (inglés). */
  name: string;
  label: string;
  kind: SettingsKind;
  required?: boolean;
  /** Solo se envía al crear; al editar se muestra de solo lectura. */
  immutable?: boolean;
  maxLength?: number;
  help?: string;
  options?: readonly SettingsOption[];
  /** Normalización del texto escrito. */
  transform?: "upper" | "lower";
  pattern?: RegExp;
  patternMessage?: string;
  min?: number;
  max?: number;
}

export type SettingsSlug = "formatos-de-codigo" | "monedas" | "impuestos";

export interface SettingsResource {
  slug: SettingsSlug;
  /** Ruta de la API bajo `/api/v1/`. */
  apiPath: string;
  /** Segmento del permiso: `settings.<permission>.read|manage`. */
  permission: string;
  title: string;
  singular: string;
  feminine: boolean;
  intro: string;
  fields: SettingsField[];
  /** Columnas del listado. */
  columns: Array<{ name: string; label: string }>;
  hasStatus: boolean;
}

export const PREFIX_PATTERN = /^[A-Z][A-Z0-9]{0,9}$/;
export const SCOPE_PATTERN = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)*$/;
export const CURRENCY_PATTERN = /^[A-Z]{3}$/;
export const TAX_CODE_PATTERN = /^[A-Z0-9][A-Z0-9._-]{0,31}$/;
/** Porcentaje decimal con hasta 6 decimales (nunca se convierte a número flotante). */
export const PERCENT_PATTERN = /^\d{1,3}(\.\d{1,6})?$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export const PERIOD_KIND_LABELS: Record<string, string> = { none: "Sin periodo", year: "Con año" };

export const ROUNDING_MODES = ["ROUND_HALF_UP", "ROUND_HALF_EVEN", "ROUND_DOWN", "ROUND_UP"] as const;
export type RoundingMode = (typeof ROUNDING_MODES)[number];
export const ROUNDING_MODE_LABELS: Record<RoundingMode, string> = {
  ROUND_HALF_UP: "Mitad alejándose de cero",
  ROUND_HALF_EVEN: "Mitad al par (redondeo bancario)",
  ROUND_DOWN: "Hacia cero (trunca)",
  ROUND_UP: "Alejándose de cero (siempre sube)",
};
export const APPLY_AT = ["line", "total"] as const;
export type ApplyAt = (typeof APPLY_AT)[number];
export const APPLY_AT_LABELS: Record<ApplyAt, string> = {
  line: "Cada línea",
  total: "Solo el total",
};

export const SETTINGS_RESOURCES: readonly SettingsResource[] = [
  {
    slug: "formatos-de-codigo",
    apiPath: "settings/code-formats",
    permission: "code_format",
    title: "Formatos de código",
    singular: "formato de código",
    feminine: false,
    intro:
      "Define cómo se numeran los documentos (requisiciones, órdenes…): prefijo, periodo y cantidad de dígitos, con el separador «-». Sin formato configurado, el sistema no genera códigos para ese ámbito. Cambiar el prefijo abre otra secuencia: no reinicia ni duplica los números ya emitidos.",
    hasStatus: false,
    columns: [
      { name: "scope", label: "Ámbito" },
      { name: "prefix", label: "Prefijo" },
      { name: "period_kind", label: "Periodo" },
      { name: "width", label: "Dígitos" },
      { name: "example", label: "Ejemplo" },
    ],
    fields: [
      {
        name: "scope",
        label: "Ámbito",
        kind: "text",
        required: true,
        immutable: true,
        maxLength: 64,
        transform: "lower",
        pattern: SCOPE_PATTERN,
        patternMessage: "Use minúsculas, dígitos y guion bajo separados por puntos (por ejemplo, modulo.documento).",
        help: "Lo define cada módulo (por ejemplo, requisitions.request). No se puede cambiar después de crear.",
      },
      {
        name: "prefix",
        label: "Prefijo",
        kind: "text",
        required: true,
        maxLength: 10,
        transform: "upper",
        pattern: PREFIX_PATTERN,
        patternMessage: "Una letra mayúscula seguida de hasta 9 letras o dígitos.",
        help: "Único en la institución.",
      },
      {
        name: "period_kind",
        label: "Periodo",
        kind: "select",
        required: true,
        options: [
          { value: "none", label: PERIOD_KIND_LABELS.none ?? "none" },
          { value: "year", label: PERIOD_KIND_LABELS.year ?? "year" },
        ],
        help: "«Con año» reinicia la numeración cada año (hora de Santo Domingo).",
      },
      { name: "width", label: "Dígitos del número", kind: "integer", required: true, min: 4, max: 10, help: "De 4 a 10." },
    ],
  },
  {
    slug: "monedas",
    apiPath: "settings/currencies",
    permission: "currency",
    title: "Monedas",
    singular: "moneda",
    feminine: true,
    intro:
      "Monedas de la institución con el código ISO 4217 y su cantidad de decimales. No hay monedas precargadas.",
    hasStatus: true,
    columns: [
      { name: "code", label: "Código" },
      { name: "name", label: "Nombre" },
      { name: "minor_units", label: "Decimales" },
    ],
    fields: [
      {
        name: "code",
        label: "Código ISO",
        kind: "text",
        required: true,
        immutable: true,
        maxLength: 3,
        transform: "upper",
        pattern: CURRENCY_PATTERN,
        patternMessage: "Tres letras mayúsculas (ISO 4217).",
        help: "No se puede cambiar después de crear.",
      },
      { name: "name", label: "Nombre", kind: "text", required: true, maxLength: 100 },
      {
        name: "minor_units",
        label: "Decimales",
        kind: "select",
        required: true,
        options: [0, 1, 2, 3, 4].map((n) => ({ value: String(n), label: String(n) })),
        help: "Escala de la moneda para redondear importes.",
      },
    ],
  },
  {
    slug: "impuestos",
    apiPath: "settings/tax-rates",
    permission: "tax_rate",
    title: "Tasas de impuesto",
    singular: "tasa de impuesto",
    feminine: true,
    intro:
      "Tasas con vigencia (porcentaje). Las tasas activas del mismo código no pueden solaparse. Una tasa no cambia su porcentaje ni su inicio: para modificarla, cierre la vigencia y cree otra. No hay tasas precargadas.",
    hasStatus: true,
    columns: [
      { name: "code", label: "Código" },
      { name: "name", label: "Nombre" },
      { name: "rate_percent", label: "Porcentaje" },
      { name: "valid_from", label: "Vigente desde" },
      { name: "valid_to", label: "Vigente hasta" },
    ],
    fields: [
      {
        name: "code",
        label: "Código",
        kind: "text",
        required: true,
        immutable: true,
        maxLength: 32,
        transform: "upper",
        pattern: TAX_CODE_PATTERN,
        patternMessage: "Use mayúsculas, dígitos, punto, guion o guion bajo (1 a 32 caracteres).",
        help: "No se puede cambiar después de crear.",
      },
      { name: "name", label: "Nombre", kind: "text", required: true, maxLength: 200 },
      {
        name: "rate_percent",
        label: "Porcentaje",
        kind: "text",
        required: true,
        immutable: true,
        maxLength: 10,
        pattern: PERCENT_PATTERN,
        patternMessage: "Número de 0 a 100 con hasta 6 decimales, con punto decimal (por ejemplo, 12.5).",
        help: "Entre 0 y 100. No se puede cambiar después de crear.",
      },
      { name: "valid_from", label: "Vigente desde", kind: "date", required: true, immutable: true, help: "No se puede cambiar después de crear." },
      { name: "valid_to", label: "Vigente hasta", kind: "date", help: "Último día de vigencia (inclusive). Vacío = sin fin." },
    ],
  },
];

export function findSettingsResource(slug: string): SettingsResource | undefined {
  return SETTINGS_RESOURCES.find((r) => r.slug === slug);
}

export const ROUNDING_PERMISSION = "rounding";

/** Permisos `read` y `manage` de un recurso a partir de los grants; `manage` exige alcance de institución. */
export function settingsPermissions(
  permission: string,
  grants: ReadonlyArray<{ permission: string; scope_type: string }>,
): { read: boolean; manage: boolean } {
  return {
    read: grants.some((g) => g.permission === `settings.${permission}.read`),
    manage: grants.some((g) => g.permission === `settings.${permission}.manage` && g.scope_type === "institution"),
  };
}

// --- Formularios ---------------------------------------------------------------------------------
export type FormValues = Record<string, string>;
export type FieldErrors = Record<string, string>;

function clean(field: SettingsField, value: string | undefined): string {
  const trimmed = (value ?? "").trim();
  if (field.transform === "upper") return trimmed.toUpperCase();
  if (field.transform === "lower") return trimmed.toLowerCase();
  return trimmed;
}

export function initialValues(resource: SettingsResource, record?: Record<string, unknown> | null): FormValues {
  const values: FormValues = {};
  for (const field of resource.fields) {
    const raw = record?.[field.name];
    values[field.name] = typeof raw === "string" ? raw : typeof raw === "number" ? String(raw) : "";
  }
  return values;
}

/** Normaliza `12.500000` a `12.5` para mostrar y editar (solo texto; no usa números flotantes). */
export function displayPercent(value: string): string {
  if (!value.includes(".")) return value;
  return value.replace(/0+$/, "").replace(/\.$/, "");
}

export function validateSettingsForm(resource: SettingsResource, values: FormValues, mode: "create" | "edit"): FieldErrors {
  const errors: FieldErrors = {};
  for (const field of resource.fields) {
    if (mode === "edit" && field.immutable) continue;
    const value = clean(field, values[field.name]);
    if (!value) {
      if (field.required) errors[field.name] = field.kind === "select" ? `Seleccione ${field.label.toLowerCase()}.` : `${field.label} es obligatorio.`;
      continue;
    }
    if (field.kind === "integer") {
      const number = Number(value);
      if (!/^\d+$/.test(value) || number < (field.min ?? 0) || number > (field.max ?? Number.MAX_SAFE_INTEGER)) {
        errors[field.name] = `Ingrese un número entero entre ${field.min ?? 0} y ${field.max ?? "el máximo permitido"}.`;
      }
    } else if (field.kind === "date") {
      if (!DATE_PATTERN.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00Z`))) errors[field.name] = "Fecha no válida.";
    } else if (field.pattern && !field.pattern.test(value)) {
      errors[field.name] = field.patternMessage ?? "Formato no válido.";
    } else if (field.maxLength && value.length > field.maxLength) {
      errors[field.name] = `Máximo ${field.maxLength} caracteres.`;
    } else if (field.kind === "select" && field.options && !field.options.some((o) => o.value === value)) {
      errors[field.name] = "Opción no válida.";
    }
  }
  if (resource.slug === "impuestos") {
    const rate = clean(resource.fields.find((f) => f.name === "rate_percent") as SettingsField, values.rate_percent);
    if (mode === "create" && !errors.rate_percent && rate) {
      const [whole = "0", fraction = ""] = rate.split(".");
      if (Number(whole) > 100 || (Number(whole) === 100 && /[1-9]/.test(fraction))) errors.rate_percent = "El porcentaje no puede superar 100.";
    }
    const from = (values.valid_from ?? "").trim();
    const to = (values.valid_to ?? "").trim();
    if (!errors.valid_to && !errors.valid_from && from && to && to < from) {
      errors.valid_to = "La fecha de fin no puede ser anterior a la de inicio.";
    }
  }
  return errors;
}

function toPayloadValue(field: SettingsField, value: string): string | number {
  return field.kind === "integer" || (field.kind === "select" && field.name === "minor_units") ? Number(value) : value;
}

/** Cuerpo del POST: todos los campos con valor; los opcionales vacíos se omiten. */
export function buildSettingsCreatePayload(resource: SettingsResource, values: FormValues): Record<string, string | number> {
  const payload: Record<string, string | number> = {};
  for (const field of resource.fields) {
    const value = clean(field, values[field.name]);
    if (value) payload[field.name] = toPayloadValue(field, value);
  }
  return payload;
}

/** Cuerpo del PATCH: solo los campos editables que cambiaron (`valid_to` vaciado se envía `null`). Sin cambios: `{}`. */
export function buildSettingsPatchPayload(
  resource: SettingsResource,
  original: Record<string, unknown>,
  values: FormValues,
): Record<string, string | number | null> {
  const payload: Record<string, string | number | null> = {};
  for (const field of resource.fields) {
    if (field.immutable) continue;
    const raw = original[field.name];
    const before = typeof raw === "string" ? raw : typeof raw === "number" ? String(raw) : "";
    const after = clean(field, values[field.name]);
    if (after === before) continue;
    if (after === "") {
      if (!field.required) payload[field.name] = null;
    } else {
      payload[field.name] = toPayloadValue(field, after);
    }
  }
  return payload;
}

const TYPE_TO_FIELD: Record<string, { field: string; message: string }> = {
  "/problems/duplicate-scope": { field: "scope", message: "Ya existe un formato para ese ámbito." },
  "/problems/duplicate-prefix": { field: "prefix", message: "Ya existe un formato con ese prefijo." },
  "/problems/prefix-already-used": { field: "prefix", message: "Ese prefijo ya emitió códigos en otro ámbito y no se puede reutilizar." },
  "/problems/duplicate-code": { field: "code", message: "Ya existe un registro con ese código." },
  "/problems/tax-rate-overlap": {
    field: "valid_from",
    message: "La vigencia se solapa con otra tasa activa del mismo código. Cierre la vigencia anterior primero.",
  },
  "/problems/invalid-date-range": { field: "valid_to", message: "La fecha de fin no puede ser anterior a la de inicio." },
};

/** Errores por campo de un Problem Details: `errors[]` del 422 y conflictos conocidos del 409. */
export function settingsFieldErrors(resource: SettingsResource, problem: Problem, mode: "create" | "edit"): FieldErrors {
  const known = new Set(resource.fields.map((f) => f.name));
  const errors: FieldErrors = {};
  for (const item of problem.errors) {
    const name = item.field.split(".").pop() ?? item.field;
    if (known.has(name) && !errors[name]) errors[name] = item.message;
  }
  const mapped = TYPE_TO_FIELD[problem.type];
  if (mapped && known.has(mapped.field)) {
    // Al editar, un solape se debe a «Vigente hasta» o a la reactivación; se señala el campo editable.
    const field = problem.type === "/problems/tax-rate-overlap" && mode === "edit" ? "valid_to" : mapped.field;
    errors[field] ??= mapped.message;
  }
  return errors;
}

export function firstSettingsError(resource: SettingsResource, errors: FieldErrors): string | null {
  for (const field of resource.fields) if (errors[field.name]) return field.name;
  return null;
}

/** Ejemplo del código que generaría el formato (solo ilustrativo; el servidor es el que numera). */
export function codeExample(prefix: string, periodKind: string, width: number, year: number): string {
  const number = "1".padStart(width, "0");
  return periodKind === "year" ? `${prefix}-${year}-${number}` : `${prefix}-${number}`;
}

/** Valor de una celda del listado en español. */
export function cellText(resource: SettingsResource, column: string, record: Record<string, unknown>, year: number): string {
  const value = record[column];
  if (resource.slug === "formatos-de-codigo") {
    if (column === "period_kind") return PERIOD_KIND_LABELS[String(value)] ?? String(value);
    if (column === "example") return codeExample(String(record.prefix), String(record.period_kind), Number(record.width), year);
  }
  if (column === "rate_percent" && typeof value === "string") return `${displayPercent(value)} %`;
  if (column === "valid_to" && !value) return "Sin fin";
  return value === null || value === undefined ? "—" : String(value);
}
