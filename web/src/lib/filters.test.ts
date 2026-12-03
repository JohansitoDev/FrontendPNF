import { describe, expect, it } from "vitest";

import { buildQuery, hasFilters, pageTargets, parseCursor, parseHistory, parseInboxFilters, parseSearch, withQuery } from "./filters";

describe("filtros de la Bandeja ↔ URL", () => {
  it("lee solo los parámetros de la allowlist, recortados y dentro de los límites de la API", () => {
    expect(parseInboxFilters({ definition_code: " E2E-COMPRA ", subject_type: "requisicion", otro: "x" })).toEqual({
      definition_code: "E2E-COMPRA",
      subject_type: "requisicion",
    });
  });

  it("descarta vacíos, demasiado cortos o largos y toma el primero si hay varios", () => {
    expect(parseInboxFilters({ definition_code: "  ", subject_type: "ab" })).toEqual({});
    expect(parseInboxFilters({ definition_code: "x".repeat(33) })).toEqual({});
    expect(parseInboxFilters({ definition_code: ["A", "B"] })).toEqual({ definition_code: "A" });
    expect(hasFilters({})).toBe(false);
    expect(hasFilters({ subject_type: "viatico" })).toBe(true);
  });

  it("construye la URL omitiendo vacíos y codificando los valores", () => {
    expect(buildQuery({ definition_code: "A B", subject_type: undefined, cursor: "" })).toBe("definition_code=A+B");
    expect(withQuery("/bandeja", {})).toBe("/bandeja");
    expect(withQuery("/bandeja", { subject_type: "requisicion" })).toBe("/bandeja?subject_type=requisicion");
  });

  it("la búsqueda de Organización se recorta a 100 caracteres", () => {
    expect(parseSearch("  Sur ")).toBe("Sur");
    expect(parseSearch("x".repeat(150))).toHaveLength(100);
    expect(parseSearch("   ")).toBeUndefined();
    expect(parseSearch(undefined)).toBeUndefined();
  });
});

describe("paginación con «Anterior»", () => {
  it("valida cursores y pila de cursores", () => {
    expect(parseCursor("abc_DEF-123")).toBe("abc_DEF-123");
    expect(parseCursor("a b")).toBeUndefined();
    expect(parseCursor("a,b")).toBeUndefined();
    expect(parseHistory("c1,c2,%%,c3")).toEqual(["c1", "c2", "c3"]);
    expect(parseHistory(undefined)).toEqual([]);
  });

  it("primera página: solo «Siguiente», que apila el cursor actual (ninguno)", () => {
    expect(pageTargets({ history: [], nextCursor: "c1" })).toEqual({ previous: null, next: { cursor: "c1", history: [] } });
  });

  it("segunda página: «Anterior» vuelve a la primera sin cursor", () => {
    expect(pageTargets({ cursor: "c1", history: [], nextCursor: "c2" })).toEqual({
      previous: { history: [] },
      next: { cursor: "c2", history: ["c1"] },
    });
  });

  it("tercera página: «Anterior» regresa al cursor previo y conserva el resto de la pila", () => {
    const targets = pageTargets({ cursor: "c2", history: ["c1"], nextCursor: null });
    expect(targets.previous).toEqual({ cursor: "c1", history: [] });
    expect(targets.next).toBeNull();
  });

  it("sin cursor ni siguiente no hay navegación", () => {
    expect(pageTargets({ history: [] })).toEqual({ previous: null, next: null });
  });
});
