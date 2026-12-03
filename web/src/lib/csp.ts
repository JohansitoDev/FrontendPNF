/**
 * Content Security Policy estricta con nonce (ADR 0011; docs/05 no la define: decisión técnica).
 * `form-action` incluye el origen del proveedor OIDC porque Chrome también aplica esa directiva a las
 * redirecciones posteriores a un POST (el cierre de sesión redirige al proveedor).
 */
export interface CspOptions {
  nonce: string;
  development: boolean;
  /** Origen del proveedor OIDC (p. ej. `https://idp.example.test`), si se conoce. */
  issuerOrigin?: string;
  /** Añade `upgrade-insecure-requests` (solo cuando el sitio se sirve por https). */
  upgradeInsecure: boolean;
}

export function generateNonce(): string {
  return Buffer.from(crypto.randomUUID()).toString("base64");
}

export function buildCsp({ nonce, development, issuerOrigin, upgradeInsecure }: CspOptions): string {
  const formAction = ["'self'", ...(issuerOrigin ? [issuerOrigin] : [])].join(" ");
  const directives = [
    "default-src 'self'",
    // 'strict-dynamic' propaga la confianza a los scripts que carga Next; sin 'unsafe-inline'.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${development ? " 'unsafe-eval'" : ""}`,
    `style-src 'self' 'nonce-${nonce}'${development ? " 'unsafe-inline'" : ""}`,
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    `form-action ${formAction}`,
    "frame-ancestors 'none'",
  ];
  if (upgradeInsecure) directives.push("upgrade-insecure-requests");
  return directives.join("; ");
}

/** Cabeceras de seguridad que no dependen de la petición. */
export const STATIC_SECURITY_HEADERS: ReadonlyArray<readonly [string, string]> = [
  ["X-Content-Type-Options", "nosniff"],
  ["Referrer-Policy", "strict-origin-when-cross-origin"],
  ["Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=()"],
  ["X-Frame-Options", "DENY"],
  ["Cross-Origin-Opener-Policy", "same-origin"],
];
