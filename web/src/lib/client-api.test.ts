import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { bffRequest } from "./client-api";

const assign = vi.fn();

beforeEach(() => {
  assign.mockReset();
  vi.stubGlobal("window", { location: { origin: "http://localhost:3000", pathname: "/administracion/flujos", search: "?q=x", assign } });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

function stubFetch(response: Response | Error) {
  const fetchMock = vi.fn(async () => {
    if (response instanceof Error) throw response;
    return response;
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("bffRequest", () => {
  it("envía CSRF, If-Match e Idempotency-Key y el cuerpo JSON", async () => {
    const fetchMock = stubFetch(new Response("{}", { status: 200 }));
    const result = await bffRequest("PUT", "workflow/definitions/d/versions/v", { body: { a: 1 }, ifMatch: '"3"', idempotencyKey: "clave-1" });
    expect(result.ok).toBe(true);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/bff/api/workflow/definitions/d/versions/v");
    expect(init.method).toBe("PUT");
    expect(init.headers).toEqual({ "X-SIGAP-CSRF": "1", "Content-Type": "application/json", "If-Match": '"3"', "Idempotency-Key": "clave-1" });
    expect(init.body).toBe('{"a":1}');
  });
  it("sin opciones solo envía la cabecera CSRF", async () => {
    const fetchMock = stubFetch(new Response("{}", { status: 200 }));
    await bffRequest("GET", "me");
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(init.headers).toEqual({ "X-SIGAP-CSRF": "1" });
    expect(init.body).toBeUndefined();
  });
  it("un 401 lleva al inicio de sesión conservando la ruta", async () => {
    stubFetch(new Response(JSON.stringify({ type: "/problems/unauthenticated", status: 401 }), { status: 401 }));
    const result = await bffRequest("POST", "x");
    expect(result.ok).toBe(false);
    expect(assign).toHaveBeenCalledTimes(1);
    const url = assign.mock.calls[0]?.[0] as URL;
    expect(url.pathname).toBe("/auth/login");
    expect(url.searchParams.get("returnTo")).toBe("/administracion/flujos?q=x");
  });
  it("un error de la API se devuelve como problema y no redirige", async () => {
    stubFetch(new Response(JSON.stringify({ type: "/problems/precondition-failed", status: 412 }), { status: 412 }));
    const result = await bffRequest("PUT", "x", { ifMatch: '"1"' });
    expect(result).toMatchObject({ ok: false, problem: { status: 412, type: "/problems/precondition-failed" } });
    expect(assign).not.toHaveBeenCalled();
  });
  it("un fallo de red es un problema sintético", async () => {
    stubFetch(new Error("offline"));
    const result = await bffRequest("GET", "x");
    expect(result).toMatchObject({ ok: false, problem: { status: 0 } });
  });
});
