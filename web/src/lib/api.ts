/**
 * Acceso a la API desde el servidor (Server Components): usa la sesión directamente, sin pasar por
 * el proxy `/bff/api`. El token de acceso nunca llega al navegador.
 */
import { createApiClient } from "@sigap/api-client";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";

import { getConfig } from "./config";
import { parseProblem, type Problem } from "./problem";
import { forceRefresh, getActiveSession, type ActiveSession } from "./session";

const TIMEOUT_MS = 15_000;

export type ApiResult<T> = { ok: true; data: T } | { ok: false; problem: Problem };

function buildClient(initial: ActiveSession) {
  let session = initial;
  const attempt = (request: Request, active: ActiveSession): Promise<Response> => {
    const headers = new Headers(request.headers);
    headers.set("authorization", `Bearer ${active.accessToken}`);
    return fetch(new Request(request, { headers, redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) }));
  };
  const customFetch = async (request: Request): Promise<Response> => {
    const copy = request.clone();
    let response = await attempt(request, session);
    if (response.status === 401) {
      await response.body?.cancel();
      const renewed = await forceRefresh(session);
      if (renewed) {
        session = renewed;
        response = await attempt(copy, session);
      }
    }
    return response;
  };
  return createApiClient({ baseUrl: getConfig().apiBaseUrl.origin, fetch: customFetch });
}

/**
 * Cliente de la API con la sesión actual. Sin sesión redirige al inicio de sesión (conservando la
 * ruta de retorno). Memoizado por petición.
 */
export const getApi = cache(async () => {
  const session = await getActiveSession();
  if (!session) {
    // `x-pathname` lo fija proxy.ts: permite volver a la ruta pedida tras iniciar sesión.
    const returnTo = (await headers()).get("x-pathname") ?? "/";
    redirect(`/auth/login?returnTo=${encodeURIComponent(returnTo)}`);
  }
  return buildClient(session);
});

/** Convierte la respuesta de openapi-fetch en un resultado con Problem Details parseado. */
export function toResult<T>(result: { data?: T; error?: unknown; response: Response }): ApiResult<T> {
  if (result.response.ok && result.data !== undefined) return { ok: true, data: result.data };
  if (result.response.ok) {
    // 204 u otra respuesta sin cuerpo.
    return { ok: true, data: undefined as T };
  }
  return { ok: false, problem: parseProblem(result.error, result.response.status) };
}

export function networkFailure(): ApiResult<never> {
  return { ok: false, problem: parseProblem(undefined, 503) };
}

/** Ejecuta una llamada tipada y la convierte en `ApiResult`; un fallo de red es un 503 sintético. */
export async function safeCall<T>(
  call: () => Promise<{ data?: T; error?: unknown; response: Response }>,
): Promise<ApiResult<T>> {
  try {
    return toResult(await call());
  } catch {
    return networkFailure();
  }
}

/** Datos del usuario actual, memoizados por petición (layout y páginas comparten la llamada). */
export const getMe = cache(async () => {
  const api = await getApi();
  return safeCall(() => api.GET("/api/v1/me"));
});

export const getMyPermissions = cache(async () => {
  const api = await getApi();
  return safeCall(() => api.GET("/api/v1/me/permissions"));
});

/** Tareas abiertas visibles para el actor (cálculo del servidor; mismas reglas que la Bandeja). */
export const getTaskSummary = cache(async () => {
  const api = await getApi();
  return safeCall(() => api.GET("/api/v1/workflow/tasks/summary"));
});

/** Como `safeCall`, pero conserva el `ETag` de la respuesta (necesario para el `If-Match` del PATCH). */
export async function safeCallWithEtag<T>(
  call: () => Promise<{ data?: T; error?: unknown; response: Response }>,
): Promise<ApiResult<T> & { etag?: string | null }> {
  try {
    const raw = await call();
    return { ...toResult(raw), etag: raw.response.headers.get("etag") };
  } catch {
    return networkFailure();
  }
}
