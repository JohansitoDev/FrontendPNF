/** Inicio de sesión: authorization code + PKCE S256 con `state` y `nonce` (ADR 0011). */
import { NextRequest, NextResponse } from "next/server";

import { getConfig } from "@/lib/config";
import { LOGIN_COOKIE_MAX_AGE_SECONDS, sealLoginTransaction } from "@/lib/login-transaction";
import { beginLogin, safeReturnTo } from "@/lib/oidc";
import { loginCookieName } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const config = getConfig();
  try {
    const { url, transaction } = await beginLogin(safeReturnTo(request.nextUrl.searchParams.get("returnTo")));
    const response = NextResponse.redirect(url, 302);
    response.cookies.set(loginCookieName(), sealLoginTransaction(transaction, config.keys), {
      httpOnly: true,
      secure: config.cookieSecure,
      sameSite: "lax",
      path: "/",
      maxAge: LOGIN_COOKIE_MAX_AGE_SECONDS,
    });
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch {
    return NextResponse.redirect(new URL("/auth/error?motivo=proveedor", config.webBaseUrl), 303);
  }
}
