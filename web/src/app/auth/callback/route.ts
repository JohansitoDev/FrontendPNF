/** Retorno del proveedor OIDC: valida state, nonce y PKCE, crea la sesión server-side. */
import { createHash } from "node:crypto";

import { NextRequest, NextResponse } from "next/server";

import { getConfig } from "@/lib/config";
import { openLoginTransaction } from "@/lib/login-transaction";
import { completeLogin } from "@/lib/oidc";
import { expiredCookieOptions, loginCookieName, sessionCookieName, sessionCookieOptions } from "@/lib/session";
import { createSession, deleteSession, purgeExpiredSessions } from "@/lib/session-store";

export const dynamic = "force-dynamic";

function failure(reason: string): NextResponse {
  const config = getConfig();
  const response = NextResponse.redirect(new URL(`/auth/error?motivo=${reason}`, config.webBaseUrl), 303);
  response.cookies.set(loginCookieName(), "", expiredCookieOptions());
  response.headers.set("Cache-Control", "no-store");
  return response;
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const config = getConfig();
  const raw = request.cookies.get(loginCookieName())?.value;
  const transaction = raw ? openLoginTransaction(raw, config.keys) : null;
  if (!transaction) return failure("transaccion");

  // La URL se reconstruye con el origen público (WEB_BASE_URL), no con el de la petición interna.
  const currentUrl = new URL(`${request.nextUrl.pathname}${request.nextUrl.search}`, config.webBaseUrl);
  let sub: string;
  let sessionToken: string;
  try {
    const result = await completeLogin(currentUrl, transaction);
    sub = result.sub;
    const userAgent = request.headers.get("user-agent");
    sessionToken = await createSession(
      sub,
      result.tokens,
      userAgent ? createHash("sha256").update(userAgent).digest() : undefined,
    );
  } catch {
    return failure("autenticacion");
  }

  // Una sesión previa en la misma cookie se descarta (evita fijación y filas huérfanas).
  const previous = request.cookies.get(sessionCookieName())?.value;
  if (previous) await deleteSession(previous).catch(() => undefined);
  void purgeExpiredSessions();

  const response = NextResponse.redirect(new URL(transaction.returnTo, config.webBaseUrl), 303);
  response.cookies.set(sessionCookieName(), sessionToken, sessionCookieOptions());
  response.cookies.set(loginCookieName(), "", expiredCookieOptions());
  response.headers.set("Cache-Control", "no-store");
  return response;
}
