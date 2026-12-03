"use client";

/**
 * Peticiones del navegador al BFF (`/bff/api/...`, ADR 0011): JSON, cabecera CSRF y `If-Match`
 * cuando se indica. Un 401 lleva al inicio de sesión; un fallo de red es un problema sintético.
 */
import { networkProblem, readProblem, type Problem } from "./problem";

export type BffResult = { ok: true; response: Response } | { ok: false; problem: Problem };

export function goToLogin(): void {
  const login = new URL("/auth/login", window.location.origin);
  login.searchParams.set("returnTo", window.location.pathname + window.location.search);
  window.location.assign(login);
}

export async function bffRequest(
  method: "GET" | "POST" | "PUT" | "PATCH",
  path: string,
  options: { body?: unknown; ifMatch?: string; idempotencyKey?: string; signal?: AbortSignal } = {},
): Promise<BffResult> {
  const headers: Record<string, string> = { "X-SIGAP-CSRF": "1" };
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  if (options.ifMatch) headers["If-Match"] = options.ifMatch;
  if (options.idempotencyKey) headers["Idempotency-Key"] = options.idempotencyKey;
  try {
    const response = await fetch(`/bff/api/${path}`, {
      method,
      headers,
      ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
      ...(options.signal ? { signal: options.signal } : {}),
    });
    if (response.status === 401) {
      goToLogin();
      return { ok: false, problem: await readProblem(response) };
    }
    if (!response.ok) return { ok: false, problem: await readProblem(response) };
    return { ok: true, response };
  } catch {
    return { ok: false, problem: networkProblem() };
  }
}

/** Errores de validación (422) por campo: último segmento de la ruta → mensaje. */
export function fieldErrorMap(problem: Problem, known: readonly string[]): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const item of problem.errors) {
    const name = item.field.split(".").pop() ?? item.field;
    if (known.includes(name) && !errors[name]) errors[name] = item.message;
  }
  return errors;
}
