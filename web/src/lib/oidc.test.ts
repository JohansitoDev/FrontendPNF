import { describe, expect, it } from "vitest";

import { safeReturnTo } from "./oidc";

describe("returnTo del login", () => {
  it("acepta rutas internas", () => {
    expect(safeReturnTo("/bandeja")).toBe("/bandeja");
    expect(safeReturnTo("/organizacion/sedes?q=norte")).toBe("/organizacion/sedes?q=norte");
  });

  it("evita el redireccionamiento abierto", () => {
    for (const bad of ["//evil.example.test", "https://evil.example.test", "/\\evil.example.test", "evil", "", "/a\nb", "/auth/login", "/bff/api/me"]) {
      expect(safeReturnTo(bad)).toBe("/");
    }
    expect(safeReturnTo(null)).toBe("/");
    expect(safeReturnTo(undefined)).toBe("/");
    expect(safeReturnTo(`/${"a".repeat(600)}`)).toBe("/");
  });
});
