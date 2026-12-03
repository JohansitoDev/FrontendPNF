import { describe, expect, it } from "vitest";

import { isDefinitiveRefreshFailure, RefreshRejectedError } from "./refresh-error";

describe("clasificación de fallos de renovación", () => {
  it("invalid_grant, 4xx y sesión sin refresh token son definitivos (cierran la sesión)", () => {
    expect(isDefinitiveRefreshFailure({ error: "invalid_grant", status: 400 })).toBe(true);
    expect(isDefinitiveRefreshFailure({ status: 401 })).toBe(true);
    expect(isDefinitiveRefreshFailure({ status: 499 })).toBe(true);
    expect(isDefinitiveRefreshFailure(new RefreshRejectedError())).toBe(true);
  });

  it("5xx, red caída, tiempo agotado y errores desconocidos son transitorios (no cierran la sesión)", () => {
    expect(isDefinitiveRefreshFailure({ status: 500 })).toBe(false);
    expect(isDefinitiveRefreshFailure({ status: 503, error: "server_error" })).toBe(false);
    expect(isDefinitiveRefreshFailure(new TypeError("fetch failed"))).toBe(false);
    expect(isDefinitiveRefreshFailure(new DOMException("timeout", "TimeoutError"))).toBe(false);
    expect(isDefinitiveRefreshFailure(null)).toBe(false);
    expect(isDefinitiveRefreshFailure("texto")).toBe(false);
  });
});
