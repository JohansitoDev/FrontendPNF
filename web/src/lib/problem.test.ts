import { describe, expect, it } from "vitest";

import { networkProblem, parseProblem, problemMessage, readProblem } from "./problem";

describe("Problem Details", () => {
  it("parsea un cuerpo completo de la API, incluidos los errores por campo", () => {
    const problem = parseProblem(
      {
        type: "/problems/validation-error",
        title: "Datos no válidos",
        status: 422,
        detail: "Revise los datos.",
        instance: "/api/v1/workflow/tasks/x/decisions",
        correlation_id: "abc-123",
        errors: [{ field: "body.reason", message: "El motivo es obligatorio.", type: "string_too_short" }],
      },
      422,
    );
    expect(problem).toMatchObject({ status: 422, correlationId: "abc-123", type: "/problems/validation-error" });
    expect(problem.errors).toEqual([
      { field: "body.reason", message: "El motivo es obligatorio.", type: "string_too_short" },
    ]);
  });

  it("es tolerante con cuerpos no válidos: nunca lanza y usa el estado HTTP", () => {
    for (const body of [undefined, null, "texto", 42, [], { status: "x", errors: "no" }]) {
      const problem = parseProblem(body, 500);
      expect(problem.status).toBe(500);
      expect(problem.errors).toEqual([]);
    }
  });

  it("descarta errores mal formados y limita la cantidad y el largo del texto", () => {
    const errors = [null, 3, { field: "a" }, ...Array.from({ length: 80 }, (_, i) => ({ field: `f${i}`, message: "m".repeat(2000) }))];
    const problem = parseProblem({ detail: "d".repeat(5000), errors }, 422);
    expect(problem.errors).toHaveLength(47); // solo se examinan los primeros 50 elementos
    expect(problem.errors[0]?.message).toHaveLength(500);
    expect(problem.detail).toHaveLength(500);
  });

  it("devuelve mensajes en español: 5xx y 401 con texto propio, 4xx con el detalle de la API", () => {
    expect(problemMessage(parseProblem({ status: 503, detail: "interno: postgres caído" }, 503))).toBe(
      "El servicio no está disponible. Intente de nuevo más tarde.",
    );
    expect(problemMessage(parseProblem({ type: "/problems/unauthenticated" }, 401))).toContain("sesión");
    expect(
      problemMessage(parseProblem({ type: "/problems/initiator-cannot-decide", status: 403, detail: "x" }, 403)),
    ).toBe("Quien inició el trámite no puede decidir sus tareas.");
    expect(problemMessage(parseProblem({ status: 409, detail: "La tarea ya fue decidida." }, 409))).toBe(
      "La tarea ya fue decidida.",
    );
    expect(problemMessage(parseProblem({ status: 404 }, 404))).toContain("no existe");
    expect(problemMessage(networkProblem())).toBe("Ocurrió un error inesperado.");
  });

  it("el proveedor de identidad caído tiene mensaje propio en español", () => {
    expect(problemMessage(parseProblem({ type: "/problems/idp-unavailable", status: 503 }, 503))).toContain("proveedor de identidad");
  });

  it("lee el Problem Details de una respuesta, incluso si el cuerpo no es JSON", async () => {
    const ok = await readProblem(
      new Response(JSON.stringify({ type: "/problems/forbidden", status: 403, detail: "No permitido." }), {
        status: 403,
        headers: { "Content-Type": "application/problem+json" },
      }),
    );
    expect(ok.status).toBe(403);
    const html = await readProblem(new Response("<html>502</html>", { status: 502 }));
    expect(html.status).toBe(502);
    expect(problemMessage(html)).toContain("servicio");
  });
});
