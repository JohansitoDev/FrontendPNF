/**
 * Transacción de login (state, nonce y code_verifier PKCE) en una cookie HttpOnly de corta duración.
 *
 * Decisión (ADR 0011): cookie cifrada con AES-256-GCM (misma clave y formato que la sesión, AAD fija)
 * en lugar de una fila en `bff.sessions`: `/auth/login` es público y no debe poder llenar la tabla
 * de sesiones; la cookie no guarda nada del lado del servidor y caduca a los 10 minutos.
 */
import { open, seal, sealedFromCookie, sealedToCookie, type Keyring } from "./crypto";
import type { LoginTransaction } from "./oidc";

const AAD = Buffer.from("sigap:bff:login-transaction:v1", "utf8");
export const LOGIN_COOKIE_MAX_AGE_SECONDS = 600;

export function sealLoginTransaction(transaction: LoginTransaction, keyring: Keyring): string {
  return sealedToCookie(seal(JSON.stringify(transaction), AAD, keyring));
}

/** Devuelve la transacción o null si la cookie fue manipulada, es ilegible o venció. */
export function openLoginTransaction(
  value: string,
  keyring: Keyring,
  nowSeconds = Math.floor(Date.now() / 1000),
): LoginTransaction | null {
  try {
    const parsed: unknown = JSON.parse(open(sealedFromCookie(value), AAD, keyring).toString("utf8"));
    if (typeof parsed !== "object" || parsed === null) return null;
    const t = parsed as Record<string, unknown>;
    if (
      typeof t.state !== "string" ||
      typeof t.nonce !== "string" ||
      typeof t.codeVerifier !== "string" ||
      typeof t.returnTo !== "string" ||
      typeof t.expiresAt !== "number"
    ) {
      return null;
    }
    if (t.expiresAt < nowSeconds) return null;
    return {
      state: t.state,
      nonce: t.nonce,
      codeVerifier: t.codeVerifier,
      returnTo: t.returnTo,
      expiresAt: t.expiresAt,
    };
  } catch {
    return null;
  }
}
