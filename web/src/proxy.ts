/**
 * Proxy de Next 16 (antes `middleware`): CSP con nonce por petición y cabeceras de seguridad.
 * Las rutas del BFF (`/auth`, `/bff`) también las reciben; excluye los recursos estáticos y
 * `/bff/api/documents/files` (subida y descarga de documentos, ADR 0011 y 0014): con el proxy, Next
 * copia el cuerpo de la petición en memoria y lo trunca en silencio al superar 10 MB, lo que
 * corrompería una subida y rompería el streaming. Esas rutas añaden sus propias cabeceras de
 * seguridad en el route handler.
 */
import { NextRequest, NextResponse } from "next/server";

import { buildCsp, generateNonce, STATIC_SECURITY_HEADERS } from "@/lib/csp";

function originOf(value: string | undefined): string | undefined {
  if (!value) return undefined;
  try {
    return new URL(value).origin;
  } catch {
    return undefined;
  }
}

export function proxy(request: NextRequest): NextResponse {
  const nonce = generateNonce();
  const webBase = originOf(process.env.WEB_BASE_URL);
  const csp = buildCsp({
    nonce,
    development: process.env.NODE_ENV === "development",
    issuerOrigin: originOf(process.env.OIDC_ISSUER_URL),
    upgradeInsecure: webBase?.startsWith("https:") ?? false,
  });

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("x-pathname", `${request.nextUrl.pathname}${request.nextUrl.search}`);
  requestHeaders.set("Content-Security-Policy", csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  for (const [name, value] of STATIC_SECURITY_HEADERS) response.headers.set(name, value);
  if (webBase?.startsWith("https:")) {
    response.headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
  return response;
}

export const config = {
  matcher: [
    {
      source: "/((?!_next/static|_next/image|favicon.ico|bff/api/documents/files(?:/|$)).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
