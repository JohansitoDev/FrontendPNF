/**
 * Clasificación de los fallos al renovar tokens (ADR 0011).
 *
 * Solo un rechazo DEFINITIVO del proveedor (`invalid_grant` o cualquier 4xx del endpoint de tokens, o
 * una sesión sin refresh token) justifica cerrar la sesión. Un error de red, un tiempo agotado o un 5xx
 * son transitorios: la sesión se conserva y el BFF responde 503 para que se reintente.
 */

/** La sesión no puede renovarse nunca (p. ej. no guarda refresh token). */
export class RefreshRejectedError extends Error {
  constructor(message = "La sesión no puede renovarse") {
    super(message);
    this.name = "RefreshRejectedError";
  }
}

/** El proveedor de identidad no está disponible ahora (red, tiempo agotado o 5xx). */
export class IdpUnavailableError extends Error {
  constructor() {
    super("El proveedor de identidad no está disponible");
    this.name = "IdpUnavailableError";
  }
}

export function isDefinitiveRefreshFailure(error: unknown): boolean {
  if (error instanceof RefreshRejectedError) return true;
  if (typeof error !== "object" || error === null) return false;
  const e = error as { error?: unknown; status?: unknown };
  if (e.error === "invalid_grant") return true;
  return typeof e.status === "number" && e.status >= 400 && e.status < 500;
}
