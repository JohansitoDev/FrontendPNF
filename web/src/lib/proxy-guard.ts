/**
 * Reglas puras del proxy `/bff/api/*` (ADR 0011): métodos, CSRF, cabeceras, ruta y Location.
 * Sin dependencias de Next para poder probarlas con Vitest.
 */

export const ALLOWED_METHODS = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"] as const;
const SAFE_METHODS = new Set(["GET", "HEAD"]);

/** Cabeceras de la petición que se reenvían a la API (todo lo demás se descarta). */
export const REQUEST_HEADER_ALLOWLIST = [
  "if-match",
  "idempotency-key",
  "content-type",
  "x-correlation-id",
] as const;

/** Cabeceras de la respuesta que se devuelven al navegador. */
export const RESPONSE_HEADER_ALLOWLIST = [
  "content-type",
  "etag",
  "location",
  "idempotency-replayed",
  "x-correlation-id",
  "retry-after",
  "www-authenticate",
] as const;

/** Cabeceras extra solo en las rutas de transferencia de documentos (ADR 0011, enmienda U2). */
export const TRANSFER_REQUEST_HEADERS = ["content-disposition"] as const;
export const TRANSFER_RESPONSE_HEADERS = ["content-disposition", "x-content-type-options", "content-length"] as const;

export const CSRF_HEADER = "x-sigap-csrf";
export const MAX_REQUEST_BYTES = 1024 * 1024;
export const MAX_RESPONSE_BYTES = 5 * 1024 * 1024;
export const API_PREFIX = "/api/v1";
export const BFF_API_PREFIX = "/bff/api";

export function isAllowedMethod(method: string): boolean {
  return (ALLOWED_METHODS as readonly string[]).includes(method.toUpperCase());
}

export function isSafeMethod(method: string): boolean {
  return SAFE_METHODS.has(method.toUpperCase());
}

export type CsrfResult = { ok: true } | { ok: false; reason: "origin" | "header" };

/**
 * Protección CSRF para métodos no seguros: `Origin` exactamente igual al origen de WEB_BASE_URL y
 * la cabecera personalizada `X-SIGAP-CSRF: 1` (un formulario o una navegación entre sitios no puede
 * añadirla; una petición `fetch` entre sitios la convertiría en preflight, que el proxy no atiende).
 */
export function checkCsrf(method: string, headers: Headers, webOrigin: string): CsrfResult {
  if (isSafeMethod(method)) return { ok: true };
  if (headers.get("origin") !== webOrigin) return { ok: false, reason: "origin" };
  if (headers.get(CSRF_HEADER) !== "1") return { ok: false, reason: "header" };
  return { ok: true };
}

/** Solo comprueba el origen (formularios POST como el cierre de sesión, sin cabecera personalizada). */
export function checkSameOrigin(headers: Headers, webOrigin: string): boolean {
  return headers.get("origin") === webOrigin;
}

export type TransferKind = "upload" | "download";

/**
 * Rutas de documentos con streaming y límite propio: subida (`POST documents/files` y
 * `POST documents/files/{id}/versions`) y descarga (`GET documents/files/{id}/versions/{n}/content`).
 * El resto de rutas conserva los límites de 1 MiB y 5 MiB y la allowlist de cabeceras de siempre.
 */
export function transferKind(method: string, segments: readonly string[]): TransferKind | null {
  const verb = method.toUpperCase();
  const [root, files, id, versions, number, content] = segments;
  if (root !== "documents" || files !== "files") return null;
  if (verb === "POST") {
    if (segments.length === 2) return "upload";
    if (segments.length === 4 && id && versions === "versions") return "upload";
  }
  if (verb === "GET" && segments.length === 6 && id && versions === "versions" && number && /^\d{1,6}$/.test(number) && content === "content") {
    return "download";
  }
  return null;
}

/** ¿La ruta `documents/files...` salta `proxy.ts` (matcher) y debe llevar sus propias cabeceras? */
export function isDocumentFilesRoute(segments: readonly string[]): boolean {
  return segments[0] === "documents" && segments[1] === "files";
}

/** Cabeceras de seguridad de las respuestas de `documents/files` (no pasan por `proxy.ts`). */
export const DOCUMENT_RESPONSE_SECURITY_HEADERS: ReadonlyArray<readonly [string, string]> = [
  ["x-content-type-options", "nosniff"],
  ["content-security-policy", "default-src 'none'; sandbox"],
  ["referrer-policy", "no-referrer"],
  ["cross-origin-resource-policy", "same-origin"],
];

export function filterRequestHeaders(source: Headers, transfer = false): Headers {
  const out = new Headers();
  for (const name of transfer ? [...REQUEST_HEADER_ALLOWLIST, ...TRANSFER_REQUEST_HEADERS] : REQUEST_HEADER_ALLOWLIST) {
    const value = source.get(name);
    if (value !== null) out.set(name, value);
  }
  return out;
}

export function filterResponseHeaders(
  source: Headers,
  rewriteLocation?: (v: string) => string | null,
  transfer = false,
): Headers {
  const out = new Headers();
  for (const name of transfer ? [...RESPONSE_HEADER_ALLOWLIST, ...TRANSFER_RESPONSE_HEADERS] : RESPONSE_HEADER_ALLOWLIST) {
    const value = source.get(name);
    if (value === null) continue;
    if (name === "location") {
      const rewritten = rewriteLocation ? rewriteLocation(value) : null;
      if (rewritten) out.set("location", rewritten);
      continue;
    }
    out.set(name, value);
  }
  return out;
}

const FORBIDDEN_SEGMENT = /[\u0000-\u001f\u007f\\/%?#]/;
const SCHEME_LIKE = /^[a-z][a-z0-9+.-]*:/i;

/**
 * Normaliza los segmentos de `[...path]` (ya decodificados por Next) a una ruta de la API.
 * Rechaza (null) segmentos vacíos, `.`/`..`, separadores, `%`, barras invertidas, caracteres de
 * control y cualquier cosa con forma de URL absoluta (`https:`, `//host`). Cada segmento se
 * vuelve a codificar, de modo que no pueda alterar la estructura de la ruta.
 */
export function buildApiPath(segments: readonly string[]): string | null {
  if (segments.length === 0 || segments.length > 8) return null;
  const encoded: string[] = [];
  for (const segment of segments) {
    if (segment === "" || segment === "." || segment === "..") return null;
    if (segment.length > 128) return null;
    if (FORBIDDEN_SEGMENT.test(segment) || SCHEME_LIKE.test(segment)) return null;
    encoded.push(encodeURIComponent(segment));
  }
  return `${API_PREFIX}/${encoded.join("/")}`;
}

/**
 * Construye la URL destino y verifica (defensa en profundidad) que conserve origen y prefijo.
 * `search` se reenvía tal cual (solo query: no puede cambiar la ruta).
 */
export function buildTargetUrl(apiBase: URL, segments: readonly string[], search: string): URL | null {
  const path = buildApiPath(segments);
  if (!path) return null;
  const target = new URL(path, apiBase);
  if (target.origin !== apiBase.origin) return null;
  if (!target.pathname.startsWith(`${API_PREFIX}/`)) return null;
  if (search) target.search = search;
  return target;
}

/** Reescribe un `Location` de la API (`/api/v1/x` o absoluto en la misma API) a `/bff/api/x`. */
export function rewriteLocation(location: string, apiBase: URL): string | null {
  let url: URL;
  try {
    url = new URL(location, apiBase);
  } catch {
    return null;
  }
  if (url.origin !== apiBase.origin) return null;
  if (!url.pathname.startsWith(`${API_PREFIX}/`)) return null;
  return `${BFF_API_PREFIX}/${url.pathname.slice(API_PREFIX.length + 1)}${url.search}`;
}

export class TransferLimitError extends Error {
  constructor() {
    super("Se superó el tamaño máximo de la transferencia");
    this.name = "TransferLimitError";
  }
}

/**
 * Transforma un flujo de bytes y lo aborta con `TransferLimitError` al superar `limit`: ni la
 * subida ni la descarga se acumulan en memoria (a diferencia de `readLimited`).
 */
export function limitStream(limit: number, onChunk?: () => void): TransformStream<Uint8Array, Uint8Array> {
  let total = 0;
  return new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      total += chunk.byteLength;
      if (total > limit) {
        controller.error(new TransferLimitError());
        return;
      }
      onChunk?.();
      controller.enqueue(chunk);
    },
  });
}

/**
 * Plazo por inactividad para las transferencias de documentos: aborta (`TimeoutError`) si pasan
 * `ms` sin que `touch()` registre actividad (un bloque subido o descargado). A diferencia de un plazo
 * absoluto, una transferencia lenta pero constante de un archivo grande no se corta. `stop()` lo
 * desactiva al terminar.
 */
export function idleTimeout(ms: number): { signal: AbortSignal; touch: () => void; stop: () => void } {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const arm = () => {
    clearTimeout(timer);
    timer = setTimeout(() => controller.abort(new DOMException("Sin actividad.", "TimeoutError")), ms);
  };
  arm();
  return { signal: controller.signal, touch: arm, stop: () => clearTimeout(timer) };
}
