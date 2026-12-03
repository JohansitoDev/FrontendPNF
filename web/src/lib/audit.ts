/**
 * Filtros de la consulta de auditoría (U13) sincronizados con la URL, conversión de fechas a ISO
 * con zona America/Santo_Domingo y presentación legible de los cambios. Solo presentación: la API
 * valida y decide qué se devuelve.
 */
import { UUID_PATTERN } from "./ids";

export const OUTCOMES = ["success", "denied", "failure"] as const;
export type Outcome = (typeof OUTCOMES)[number];

export const OUTCOME_LABELS: Record<Outcome, string> = {
  success: "Correcto",
  denied: "Denegado",
  failure: "Fallido",
};

export interface AuditFilters {
  actor_id?: string;
  resource_type?: string;
  resource_id?: string;
  action?: string;
  outcome?: Outcome;
  correlation_id?: string;
  /** Fecha local (`YYYY-MM-DD`, America/Santo_Domingo), inclusiva. */
  desde?: string;
  hasta?: string;
}

type RawParams = Record<string, string | string[] | undefined>;

const TEXT_LIMITS = { resource_type: 100, resource_id: 100, action: 150, correlation_id: 128 } as const;
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

function first(value: string | string[] | undefined): string | undefined {
  return (Array.isArray(value) ? value[0] : value)?.trim() || undefined;
}

/** ¿Es una fecha de calendario real (`2026-02-30` no lo es)? */
export function isValidDate(value: string): boolean {
  const match = DATE_PATTERN.exec(value);
  if (!match) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export const FILTER_LABELS: Record<string, string> = {
  actor_id: "Id del actor",
  resource_type: "Tipo de recurso",
  resource_id: "Id del recurso",
  action: "Acción",
  correlation_id: "Correlación",
  outcome: "Resultado",
  desde: "Desde",
  hasta: "Hasta",
};

export const FILTER_MAX_LENGTH = { ...TEXT_LIMITS, actor_id: 36 } as const;

export interface ParsedAuditFilters {
  filters: AuditFilters;
  /** Nombres (legibles) de los filtros de la URL que se descartaron por no ser válidos. */
  ignored: string[];
  /** `desde` es posterior a `hasta`: el rango no se aplica. */
  invertedRange: boolean;
}

/** ¿El rango de fechas está invertido (`desde` posterior a `hasta`)? Las fechas ISO comparan como texto. */
export function isInvertedRange(filters: Pick<AuditFilters, "desde" | "hasta">): boolean {
  return Boolean(filters.desde && filters.hasta && filters.desde > filters.hasta);
}

/**
 * Lee los filtros desde `searchParams`. Los valores no válidos (UUID mal formado, fecha inexistente,
 * resultado desconocido, texto demasiado largo) se descartan pero se informan en `ignored` para avisar.
 */
export function parseAuditFiltersDetailed(params: RawParams): ParsedAuditFilters {
  const filters: AuditFilters = {};
  const ignored: string[] = [];
  const actor = first(params.actor_id);
  if (actor) {
    if (UUID_PATTERN.test(actor)) filters.actor_id = actor;
    else ignored.push(FILTER_LABELS.actor_id as string);
  }
  for (const key of ["resource_type", "resource_id", "action", "correlation_id"] as const) {
    const value = first(params[key]);
    if (!value) continue;
    if (value.length <= TEXT_LIMITS[key]) filters[key] = value;
    else ignored.push(FILTER_LABELS[key] as string);
  }
  const outcome = first(params.outcome);
  if (outcome) {
    if ((OUTCOMES as readonly string[]).includes(outcome)) filters.outcome = outcome as Outcome;
    else ignored.push(FILTER_LABELS.outcome as string);
  }
  for (const key of ["desde", "hasta"] as const) {
    const value = first(params[key]);
    if (!value) continue;
    if (isValidDate(value)) filters[key] = value;
    else ignored.push(FILTER_LABELS[key] as string);
  }
  return { filters, ignored, invertedRange: isInvertedRange(filters) };
}

/** Solo los filtros válidos (ver `parseAuditFiltersDetailed` para saber cuáles se descartaron). */
export function parseAuditFilters(params: RawParams): AuditFilters {
  return parseAuditFiltersDetailed(params).filters;
}

export function hasAuditFilters(filters: AuditFilters): boolean {
  return Object.values(filters).some(Boolean);
}

const OFFSET_FORMAT = new Intl.DateTimeFormat("en-US", { timeZone: "America/Santo_Domingo", timeZoneName: "longOffset" });

/** Desfase de America/Santo_Domingo en esa fecha (`-04:00`; sin horario de verano desde 2000). */
export function santoDomingoOffset(date: string): string {
  const at = new Date(`${date}T12:00:00Z`);
  const raw = OFFSET_FORMAT.formatToParts(at).find((p) => p.type === "timeZoneName")?.value ?? "GMT-04:00";
  const match = /GMT([+-]\d{2}):?(\d{2})?/.exec(raw);
  return match ? `${match[1]}:${match[2] ?? "00"}` : "-04:00";
}

/** Inicio del día local como ISO 8601 con desfase (`occurred_from`). */
export function dayStartIso(date: string): string {
  return `${date}T00:00:00${santoDomingoOffset(date)}`;
}

/** Fin del día local como ISO 8601 con desfase (`occurred_to`, inclusivo en la API). */
export function dayEndIso(date: string): string {
  return `${date}T23:59:59.999999${santoDomingoOffset(date)}`;
}

/** Parámetros del `GET /audit/events` (nombres de la API) a partir de los filtros de la URL. */
export function auditApiQuery(filters: AuditFilters): {
  actor_id?: string;
  resource_type?: string;
  resource_id?: string;
  action?: string;
  outcome?: Outcome;
  correlation_id?: string;
  occurred_from?: string;
  occurred_to?: string;
} {
  const query: ReturnType<typeof auditApiQuery> = {};
  for (const key of ["actor_id", "resource_type", "resource_id", "action", "outcome", "correlation_id"] as const) {
    const value = filters[key];
    if (value) Object.assign(query, { [key]: value });
  }
  // Un rango invertido no se envía (devolvería siempre vacío); la pantalla avisa.
  if (!isInvertedRange(filters)) {
    if (filters.desde) query.occurred_from = dayStartIso(filters.desde);
    if (filters.hasta) query.occurred_to = dayEndIso(filters.hasta);
  }
  return query;
}

export interface ChangeLine {
  field: string;
  before: string;
  after: string;
}

const REDACTED = "[REDACTED]";

/** Valor de un cambio en texto: vacío para `null`, «(oculto)» para lo que la API ya redactó, JSON para estructuras. */
export function formatChangeValue(value: unknown): string {
  if (value === null || value === undefined) return "(vacío)";
  if (value === REDACTED) return "(oculto)";
  if (typeof value === "string") return value === "" ? "(vacío)" : value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return JSON.stringify(value, null, 2);
}

/**
 * Cambios de un evento como líneas «campo: antes → después». `changes` tiene la forma
 * `{campo: {before, after}}`; cualquier otra estructura se muestra como valor del campo sin inventar nada.
 */
export function changeLines(changes: Record<string, unknown> | null | undefined): ChangeLine[] {
  if (!changes) return [];
  return Object.entries(changes).map(([field, change]) => {
    if (typeof change === "object" && change !== null && !Array.isArray(change) && "before" in change && "after" in change) {
      const pair = change as { before: unknown; after: unknown };
      return { field, before: formatChangeValue(pair.before), after: formatChangeValue(pair.after) };
    }
    return { field, before: "(vacío)", after: formatChangeValue(change) };
  });
}
