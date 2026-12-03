/**
 * Filtros de listados sincronizados con la URL. Los nombres de los parámetros de la Bandeja son los
 * de la allowlist de la API (`definition_code`, `subject_type`); no se inventa ninguno.
 */

export interface InboxFilters {
  definition_code?: string;
  subject_type?: string;
}

type RawParams = Record<string, string | string[] | undefined>;

const LIMITS = { definition_code: { min: 1, max: 32 }, subject_type: { min: 3, max: 64 } } as const;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** Lee los filtros de la Bandeja desde `searchParams`; descarta vacíos y valores fuera de los límites de la API. */
export function parseInboxFilters(params: RawParams): InboxFilters {
  const result: InboxFilters = {};
  for (const key of ["definition_code", "subject_type"] as const) {
    const value = first(params[key])?.trim();
    if (value && value.length >= LIMITS[key].min && value.length <= LIMITS[key].max) result[key] = value;
  }
  return result;
}

/** Construye la cadena de consulta omitiendo vacíos (sin `?`). El cursor solo se conserva si se pide. */
export function buildQuery(params: Record<string, string | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value) search.set(key, value);
  return search.toString();
}

export function withQuery(path: string, params: Record<string, string | undefined>): string {
  const qs = buildQuery(params);
  return qs ? `${path}?${qs}` : path;
}

/** Término de búsqueda de Organización: recortado y limitado a 100 caracteres (como la API). */
export function parseSearch(value: string | string[] | undefined): string | undefined {
  return first(value)?.trim().slice(0, 100) || undefined;
}

export function hasFilters(filters: InboxFilters): boolean {
  return Boolean(filters.definition_code || filters.subject_type);
}

// --- Paginación por cursor con «Anterior» -------------------------------------------------------
// La API solo devuelve `next_cursor`. «Anterior» se resuelve sin inventar nada: la URL lleva la pila
// de cursores ya visitados (`prev`, separados por coma; los cursores son base64url opaco de la API).

const CURSOR_PATTERN = /^[A-Za-z0-9_-]{1,512}$/;
const MAX_HISTORY = 20;

export function parseCursor(value: string | string[] | undefined): string | undefined {
  const raw = first(value);
  return raw && CURSOR_PATTERN.test(raw) ? raw : undefined;
}

export function parseHistory(value: string | string[] | undefined): string[] {
  const raw = first(value);
  if (!raw) return [];
  return raw
    .split(",")
    .filter((part) => CURSOR_PATTERN.test(part))
    .slice(-MAX_HISTORY);
}

export interface PageTarget {
  cursor?: string;
  history: string[];
}

/** Destinos de «Anterior» y «Siguiente» desde la página actual (`null` si no existen). */
export function pageTargets(current: { cursor?: string; history: string[]; nextCursor?: string | null }): {
  previous: PageTarget | null;
  next: PageTarget | null;
} {
  const { cursor, history, nextCursor } = current;
  let previous: PageTarget | null = null;
  if (cursor) {
    const last = history[history.length - 1];
    previous = last ? { cursor: last, history: history.slice(0, -1) } : { history: [] };
  }
  const next: PageTarget | null = nextCursor
    ? { cursor: nextCursor, history: (cursor ? [...history, cursor] : history).slice(-MAX_HISTORY) }
    : null;
  return { previous, next };
}
