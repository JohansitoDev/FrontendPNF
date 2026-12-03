import { describe, expect, it } from "vitest";

import { createApiClient } from "../src/index";

describe("createApiClient", () => {
  it("usa el fetch inyectado y la ruta tipada del esquema", async () => {
    const calls: Request[] = [];
    const client = createApiClient({
      baseUrl: "http://api.example.test",
      fetch: async (request: Request) => {
        calls.push(request);
        return new Response(JSON.stringify({ items: [], next_cursor: null }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      },
    });
    const { data, error } = await client.GET("/api/v1/branches", { params: { query: { limit: 5 } } });
    expect(error).toBeUndefined();
    expect(data).toEqual({ items: [], next_cursor: null });
    expect(calls[0]?.url).toBe("http://api.example.test/api/v1/branches?limit=5");
  });
});
