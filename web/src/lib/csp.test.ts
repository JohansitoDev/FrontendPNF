import { describe, expect, it } from "vitest";

import { buildCsp, generateNonce, STATIC_SECURITY_HEADERS } from "./csp";

describe("Content Security Policy", () => {
  const base = { nonce: "abc123", development: false, issuerOrigin: "http://localhost:18080", upgradeInsecure: false };

  it("es estricta: default-src self, sin frames, sin unsafe-inline ni unsafe-eval en producción", () => {
    const csp = buildCsp(base);
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("script-src 'self' 'nonce-abc123' 'strict-dynamic'");
    expect(csp).not.toContain("unsafe-inline");
    expect(csp).not.toContain("unsafe-eval");
  });

  it("permite el origen del proveedor solo en form-action (redirección del cierre de sesión)", () => {
    const csp = buildCsp(base);
    expect(csp).toContain("form-action 'self' http://localhost:18080");
    expect(csp.match(/localhost:18080/g)).toHaveLength(1);
  });

  it("solo en desarrollo añade unsafe-eval y unsafe-inline de estilos", () => {
    const csp = buildCsp({ ...base, development: true });
    expect(csp).toContain("'unsafe-eval'");
    expect(csp).toContain("style-src 'self' 'nonce-abc123' 'unsafe-inline'");
  });

  it("upgrade-insecure-requests solo con https", () => {
    expect(buildCsp(base)).not.toContain("upgrade-insecure-requests");
    expect(buildCsp({ ...base, upgradeInsecure: true })).toContain("upgrade-insecure-requests");
  });

  it("el nonce es distinto en cada petición", () => {
    expect(generateNonce()).not.toBe(generateNonce());
  });

  it("incluye las cabeceras de seguridad estáticas", () => {
    const names = STATIC_SECURITY_HEADERS.map(([n]) => n);
    expect(names).toEqual(expect.arrayContaining(["X-Content-Type-Options", "Referrer-Policy", "Permissions-Policy"]));
    expect(Object.fromEntries(STATIC_SECURITY_HEADERS)["X-Content-Type-Options"]).toBe("nosniff");
  });
});
