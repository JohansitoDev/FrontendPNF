import { describe, expect, it } from "vitest";

import { auditApiQuery, FILTER_MAX_LENGTH, isInvertedRange, parseAuditFiltersDetailed, changeLines, dayEndIso, dayStartIso, formatChangeValue, isValidDate, parseAuditFilters, santoDomingoOffset } from "./audit";

const UUID = "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b";

describe("fechas de los filtros", () => {
  it("convierte a ISO con el desfase de Santo Domingo", () => {
    expect(santoDomingoOffset("2026-12-03")).toBe("-04:00");
    expect(dayStartIso("2026-12-03")).toBe("2026-12-03T00:00:00-04:00");
    expect(dayEndIso("2026-12-03")).toBe("2026-12-03T23:59:59.999999-04:00");
  });
  it("valida fechas reales", () => {
    expect(isValidDate("2026-02-28")).toBe(true);
    expect(isValidDate("2026-02-30")).toBe(false);
    expect(isValidDate("03/12/2026")).toBe(false);
  });
});

describe("filtros de auditoría desde la URL", () => {
  it("acepta valores válidos y descarta los inválidos", () => {
    const filters = parseAuditFilters({
      actor_id: UUID,
      resource_type: " user_role ",
      outcome: "denied",
      desde: "2026-12-01",
      hasta: "2026-13-40",
      correlation_id: "x".repeat(129),
      action: ["a.b", "c"],
    });
    expect(filters).toEqual({ actor_id: UUID, resource_type: "user_role", outcome: "denied", desde: "2026-12-01", action: "a.b" });
    expect(parseAuditFilters({ actor_id: "no-uuid", outcome: "otro" })).toEqual({});
  });
  it("arma la consulta de la API con occurred_from y occurred_to con zona", () => {
    expect(auditApiQuery({ resource_type: "role", outcome: "success", desde: "2026-12-01", hasta: "2026-12-03" })).toEqual({
      resource_type: "role",
      outcome: "success",
      occurred_from: "2026-12-01T00:00:00-04:00",
      occurred_to: "2026-12-03T23:59:59.999999-04:00",
    });
    expect(auditApiQuery({})).toEqual({});
  });
});

describe("filtros descartados y rango invertido", () => {
  it("informa los filtros inválidos en lugar de descartarlos en silencio", () => {
    const parsed = parseAuditFiltersDetailed({ actor_id: "xx", desde: "2026-02-30", outcome: "otro", resource_type: "x".repeat(101), action: "ok" });
    expect(parsed.filters).toEqual({ action: "ok" });
    expect(parsed.ignored).toEqual(["Id del actor", "Tipo de recurso", "Resultado", "Desde"]);
    expect(parsed.invertedRange).toBe(false);
  });
  it("un rango con «desde» posterior a «hasta» se detecta y no se envía a la API", () => {
    const parsed = parseAuditFiltersDetailed({ desde: "2026-12-05", hasta: "2026-12-01" });
    expect(parsed.invertedRange).toBe(true);
    expect(isInvertedRange(parsed.filters)).toBe(true);
    expect(auditApiQuery(parsed.filters)).toEqual({});
    expect(isInvertedRange({ desde: "2026-12-01", hasta: "2026-12-01" })).toBe(false);
  });
  it("los límites de longitud de los campos coinciden con los de la API", () => {
    expect(FILTER_MAX_LENGTH).toEqual({ resource_type: 100, resource_id: 100, action: 150, correlation_id: 128, actor_id: 36 });
  });
});

describe("cambios legibles", () => {
  it("antes y después, vacíos y valores redactados", () => {
    expect(formatChangeValue(null)).toBe("(vacío)");
    expect(formatChangeValue("[REDACTED]")).toBe("(oculto)");
    expect(formatChangeValue(3)).toBe("3");
    expect(formatChangeValue(["a"])).toBe('[\n  "a"\n]');
    expect(changeLines({ name: { before: "A", after: "B" }, status: "x" })).toEqual([
      { field: "name", before: "A", after: "B" },
      { field: "status", before: "(vacío)", after: "x" },
    ]);
    expect(changeLines(null)).toEqual([]);
  });
});
