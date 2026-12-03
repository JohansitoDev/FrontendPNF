/**
 * Proxy de la API (ADR 0011): reenvía `/bff/api/<ruta>` a `API_BASE_URL/api/v1/<ruta>` con el
 * access token de la sesión. El navegador nunca ve tokens. Ante un 401 intenta un refresh.
 */
import { NextRequest } from "next/server";

import { getConfig } from "@/lib/config";
import { bffProblem } from "@/lib/problem-response";
import {
  buildTargetUrl,
  checkCsrf,
  DOCUMENT_RESPONSE_SECURITY_HEADERS,
  filterRequestHeaders,
  filterResponseHeaders,
  isAllowedMethod,
  isDocumentFilesRoute,
  idleTimeout,
  limitStream,
  MAX_REQUEST_BYTES,
  MAX_RESPONSE_BYTES,
  rewriteLocation,
  TransferLimitError,
  transferKind,
} from "@/lib/proxy-guard";
import { IdpUnavailableError } from "@/lib/refresh-error";
import { forceRefresh, getActiveSession, type ActiveSession } from "@/lib/session";

export const dynamic = "force-dynamic";

const UPSTREAM_TIMEOUT_MS = 15_000;
/**
 * Plazo por inactividad (no absoluto) de las subidas y descargas de documentos (ADR 0014): un archivo
 * grande puede tardar más que una llamada JSON mientras siga llegando (ver `idleTimeout`).
 */
const TRANSFER_IDLE_TIMEOUT_MS = 60_000;

function isLimitError(error: unknown): boolean {
  return error instanceof TransferLimitError || (error instanceof Error && error.cause instanceof TransferLimitError);
}

async function readLimited(stream: ReadableStream<Uint8Array> | null, limit: number): Promise<Uint8Array | null> {
  if (!stream) return new Uint8Array();
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

function idpUnavailable(): Response {
  return bffProblem(503, "idp-unavailable", "El proveedor de identidad no está disponible. Intente de nuevo en unos segundos.", {
    "Retry-After": "5",
  });
}

async function handle(request: NextRequest, context: { params: Promise<{ path: string[] }> }): Promise<Response> {
  const config = getConfig();
  const method = request.method.toUpperCase();
  if (!isAllowedMethod(method)) {
    return bffProblem(405, "method-not-allowed", "Método no permitido.", { Allow: "GET, HEAD, POST, PUT, PATCH, DELETE" });
  }
  const csrf = checkCsrf(method, request.headers, config.webBaseUrl.origin);
  if (!csrf.ok) {
    return bffProblem(403, "csrf", "Solicitud rechazada por la protección contra CSRF.");
  }

  const { path } = await context.params;
  const target = buildTargetUrl(config.apiBaseUrl, path, request.nextUrl.search);
  if (!target) {
    return bffProblem(400, "invalid-path", "La ruta solicitada no es válida.");
  }

  const transfer = transferKind(method, path);
  const requestLimit = transfer === "upload" ? config.uploadMaxBytes : MAX_REQUEST_BYTES;
  const declaredLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declaredLength) && declaredLength > requestLimit) {
    return bffProblem(413, "payload-too-large", "El cuerpo de la solicitud excede el tamaño máximo.");
  }
  let body: Uint8Array | undefined;
  if (method !== "GET" && method !== "HEAD" && transfer !== "upload") {
    const read = await readLimited(request.body, MAX_REQUEST_BYTES);
    if (read === null) {
      return bffProblem(413, "payload-too-large", "El cuerpo de la solicitud excede el tamaño máximo.");
    }
    body = read.byteLength > 0 ? read : undefined;
  }

  let session: ActiveSession | null;
  try {
    session = await getActiveSession();
  } catch (error) {
    if (error instanceof IdpUnavailableError) return idpUnavailable();
    throw error;
  }
  if (!session) {
    return bffProblem(401, "unauthenticated", "No hay una sesión válida.", {
      "WWW-Authenticate": 'Session realm="sigap"',
    });
  }

  const forwardHeaders = filterRequestHeaders(request.headers, transfer !== null);
  forwardHeaders.set("accept", transfer === "download" ? "*/*" : "application/json");
  // La subida se reenvía en streaming (nunca se acumula en memoria) con un tope propio.
  const idle = transfer ? idleTimeout(TRANSFER_IDLE_TIMEOUT_MS) : null;
  const uploadBody = transfer === "upload" && request.body ? request.body.pipeThrough(limitStream(config.uploadMaxBytes, idle?.touch)) : null;

  const send = async (active: ActiveSession): Promise<Response> => {
    const headers = new Headers(forwardHeaders);
    headers.set("authorization", `Bearer ${active.accessToken}`);
    const init: RequestInit & { duplex?: "half" } = {
      method,
      headers,
      body: uploadBody ?? (body ? Buffer.from(body) : undefined),
      redirect: "manual",
      cache: "no-store",
      signal: idle ? idle.signal : AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    };
    if (uploadBody) init.duplex = "half";
    return fetch(target, init);
  };

  let upstream: Response;
  try {
    upstream = await send(session);
    if (upstream.status === 401) {
      await upstream.body?.cancel();
      session = await forceRefresh(session);
      if (!session) {
        return bffProblem(401, "unauthenticated", "La sesión expiró. Inicie sesión de nuevo.", {
          "WWW-Authenticate": 'Session realm="sigap"',
        });
      }
      // Un cuerpo en streaming ya se consumió: el cliente repite la subida con la sesión renovada.
      if (uploadBody) {
        return bffProblem(401, "unauthenticated", "La sesión se renovó. Repita la subida.", {
          "WWW-Authenticate": 'Session realm="sigap"',
        });
      }
      upstream = await send(session);
    }
  } catch (error) {
    idle?.stop();
    if (error instanceof IdpUnavailableError) return idpUnavailable();
    if (isLimitError(error)) {
      return bffProblem(413, "payload-too-large", "El archivo excede el tamaño máximo permitido.");
    }
    const timeout = error instanceof DOMException && error.name === "TimeoutError";
    return timeout
      ? bffProblem(504, "upstream-timeout", "La API tardó demasiado en responder.")
      : bffProblem(503, "upstream-unavailable", "La API no está disponible.");
  }

  if (upstream.status >= 300 && upstream.status < 400) {
    await upstream.body?.cancel();
    return bffProblem(502, "upstream-redirect", "La API respondió con una redirección no permitida.");
  }
  if (transfer === "download" && upstream.ok && upstream.body) {
    // Descarga en streaming con tope propio; los errores (JSON pequeño) siguen el camino normal.
    const declared = Number(upstream.headers.get("content-length") ?? "0");
    if (Number.isFinite(declared) && declared > config.downloadMaxBytes) {
      await upstream.body.cancel();
      return bffProblem(502, "upstream-too-large", "La respuesta de la API excede el tamaño máximo.");
    }
    const streamHeaders = filterResponseHeaders(upstream.headers, undefined, true);
    streamHeaders.set("cache-control", "no-store");
    for (const [name, value] of DOCUMENT_RESPONSE_SECURITY_HEADERS) streamHeaders.set(name, value);
    idle?.touch();
    return new Response(upstream.body.pipeThrough(limitStream(config.downloadMaxBytes, idle?.touch)), {
      status: upstream.status,
      headers: streamHeaders,
    });
  }
  idle?.stop();
  const payload = await readLimited(upstream.body, MAX_RESPONSE_BYTES);
  if (payload === null) {
    return bffProblem(502, "upstream-too-large", "La respuesta de la API excede el tamaño máximo.");
  }
  const headers = filterResponseHeaders(upstream.headers, (value) => rewriteLocation(value, config.apiBaseUrl));
  headers.set("cache-control", "no-store");
  if (isDocumentFilesRoute(path)) {
    for (const [name, value] of DOCUMENT_RESPONSE_SECURITY_HEADERS) headers.set(name, value);
  }
  const noBody = method === "HEAD" || upstream.status === 204 || upstream.status === 304;
  return new Response(noBody ? null : Buffer.from(payload), { status: upstream.status, headers });
}

export { handle as GET, handle as POST, handle as PUT, handle as PATCH, handle as DELETE, handle as HEAD };
