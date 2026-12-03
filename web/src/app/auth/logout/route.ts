/**
 * Cierre de sesión (solo POST, con comprobación de Origin: un GET permitiría cerrar la sesión de otra
 * persona desde un sitio externo). Borra la sesión del servidor y hace RP-initiated logout en el
 * proveedor con `id_token_hint` y `post_logout_redirect_uri`.
 */
import { NextRequest, NextResponse } from "next/server";

import { getConfig } from "@/lib/config";
import { buildLogoutUrl } from "@/lib/oidc";
import { bffProblem } from "@/lib/problem-response";
import { checkSameOrigin } from "@/lib/proxy-guard";
import { expiredCookieOptions, sessionCookieName } from "@/lib/session";
import { deleteSession, findSession } from "@/lib/session-store";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest): Promise<Response> {
  const config = getConfig();
  if (!checkSameOrigin(request.headers, config.webBaseUrl.origin)) {
    return bffProblem(403, "csrf", "Solicitud rechazada por la protección contra CSRF.");
  }
  const token = request.cookies.get(sessionCookieName())?.value;
  let idToken: string | undefined;
  if (token) {
    const record = await findSession(token).catch(() => null);
    idToken = record?.tokens.idToken;
    await deleteSession(token).catch(() => undefined);
  }
  let destination: URL = new URL("/sesion-cerrada", config.webBaseUrl);
  try {
    destination = (await buildLogoutUrl(idToken)) ?? destination;
  } catch {
    // Sin proveedor disponible: la sesión local ya se cerró.
  }
  const response = NextResponse.redirect(destination, 303);
  response.cookies.set(sessionCookieName(), "", expiredCookieOptions());
  response.headers.set("Cache-Control", "no-store");
  return response;
}
