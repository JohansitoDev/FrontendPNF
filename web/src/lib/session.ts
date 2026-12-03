/**
 * Sesión del navegador (cookie opaca) y acceso a los tokens del servidor.
 *
 * El navegador solo ve `__Host-sigap_session` (HttpOnly, Secure, SameSite=Lax, Path=/) con un token
 * aleatorio; los tokens OIDC viven cifrados en PostgreSQL (ADR 0011).
 */
import { cookies } from "next/headers";

import { getConfig } from "./config";
import { refreshTokens, type StoredTokens } from "./oidc";
import { IdpUnavailableError } from "./refresh-error";
import { findSession, refreshWithLock, type SessionRecord } from "./session-store";

/** Margen antes de la expiración del access token para renovarlo. */
const REFRESH_MARGIN_SECONDS = 30;

export function sessionCookieName(): string {
  return getConfig().cookieSecure ? "__Host-sigap_session" : "sigap_session";
}

export function loginCookieName(): string {
  return getConfig().cookieSecure ? "__Host-sigap_login" : "sigap_login";
}

export function sessionCookieOptions() {
  const config = getConfig();
  return {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: "lax" as const,
    path: "/",
    maxAge: config.sessionAbsoluteHours * 3600,
  };
}

export function needsRefresh(tokens: StoredTokens, nowSeconds = Math.floor(Date.now() / 1000)): boolean {
  return tokens.accessExpiresAt - REFRESH_MARGIN_SECONDS <= nowSeconds;
}

export async function readSessionToken(): Promise<string | undefined> {
  return (await cookies()).get(sessionCookieName())?.value;
}

export interface ActiveSession {
  record: SessionRecord;
  accessToken: string;
}

/** Sesión vigente con un access token utilizable, o null (sin cookie, vencida o renovación fallida). */
export async function getActiveSession(): Promise<ActiveSession | null> {
  const token = await readSessionToken();
  if (!token) return null;
  const record = await findSession(token);
  if (!record) return null;
  if (!needsRefresh(record.tokens)) {
    return { record, accessToken: record.tokens.accessToken };
  }
  const outcome = await refreshWithLock(record.id, needsRefresh, refreshTokens);
  if (!outcome.ok) {
    if (outcome.transient) throw new IdpUnavailableError();
    return null;
  }
  return { record: { ...record, tokens: outcome.tokens }, accessToken: outcome.tokens.accessToken };
}

/**
 * Fuerza una renovación (p. ej. tras un 401 de la API). `rejectedAccessToken` evita renovar de más:
 * si otro proceso ya renovó, se devuelve el token nuevo.
 */
export async function forceRefresh(
  session: ActiveSession,
): Promise<ActiveSession | null> {
  const rejected = session.accessToken;
  const outcome = await refreshWithLock(
    session.record.id,
    (tokens) => tokens.accessToken === rejected,
    refreshTokens,
  );
  if (!outcome.ok) {
    if (outcome.transient) throw new IdpUnavailableError();
    return null;
  }
  return {
    record: { ...session.record, tokens: outcome.tokens },
    accessToken: outcome.tokens.accessToken,
  };
}

/** Opciones para borrar una cookie: con `__Host-` el borrado también exige Secure y Path=/. */
export function expiredCookieOptions() {
  return { ...sessionCookieOptions(), maxAge: 0 };
}
