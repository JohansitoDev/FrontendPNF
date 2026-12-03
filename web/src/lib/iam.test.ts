import { describe, expect, it } from "vitest";

import {
  assignmentState,
  buildAssignmentPayload,
  buildRolePayload,
  employeeOptionLabel,
  permissionCountText,
  scopeText,
  todayInSantoDomingo,
  toEmployeeSummary,
  validateAssignment,
  validateRole,
  validityText,
  type AssignmentForm,
} from "./iam";

const base: AssignmentForm = { roleId: "r1", scopeType: "institution", scopeId: "", validFrom: "", validTo: "" };

describe("alcance legible", () => {
  const names = new Map([
    ["b1", "SN · Sede Norte"],
    ["d1", "DA · Administrativo"],
  ]);
  it("institución, sede y departamento con su nombre", () => {
    expect(scopeText("institution", null, names)).toBe("Toda la institución");
    expect(scopeText("branch", "b1", names)).toBe("Sede: SN · Sede Norte");
    expect(scopeText("department", "d1", names)).toBe("Departamento: DA · Administrativo");
  });
  it("un alcance sin nombre resoluble no muestra el identificador", () => {
    expect(scopeText("branch", "zzz", names)).toBe("Sede: no disponible");
    expect(scopeText("department", null, names)).toBe("Departamento: no disponible");
  });
  it("vigencia con y sin fin", () => {
    expect(validityText("2026-01-01", null)).toBe("Desde 2026-01-01, sin fecha de fin");
    expect(validityText("2026-01-01", "2026-02-01")).toBe("2026-01-01 a 2026-02-01");
  });
});

describe("estado de la asignación", () => {
  const a = { scope_type: "institution", scope_id: null, valid_from: "2026-01-10", valid_to: "2026-01-20", revoked_at: null };
  it("vigente, futura, vencida y revocada", () => {
    expect(assignmentState(a, "2026-01-10")).toBe("current");
    expect(assignmentState(a, "2026-01-20")).toBe("current");
    expect(assignmentState(a, "2026-01-09")).toBe("upcoming");
    expect(assignmentState(a, "2026-01-21")).toBe("expired");
    expect(assignmentState({ ...a, revoked_at: "2026-01-12T10:00:00Z" }, "2026-01-12")).toBe("revoked");
    expect(assignmentState({ ...a, valid_to: null }, "2030-01-01")).toBe("current");
  });
  it("hoy se calcula en America/Santo_Domingo", () => {
    expect(todayInSantoDomingo(new Date("2026-12-03T02:30:00Z"))).toBe("2026-12-02");
    expect(todayInSantoDomingo(new Date("2026-12-03T05:00:00Z"))).toBe("2026-12-03");
  });
});

describe("payload de asignación", () => {
  it("institución: sin scope_id aunque el formulario lo conserve", () => {
    expect(buildAssignmentPayload({ ...base, scopeId: "x" })).toEqual({ role_id: "r1", scope_type: "institution" });
  });
  it("sede con vigencia", () => {
    expect(buildAssignmentPayload({ ...base, scopeType: "branch", scopeId: "b1", validFrom: "2026-01-01", validTo: "2026-02-01" })).toEqual({
      role_id: "r1",
      scope_type: "branch",
      scope_id: "b1",
      valid_from: "2026-01-01",
      valid_to: "2026-02-01",
    });
  });
  it("validación: rol, alcance y fechas", () => {
    expect(validateAssignment({ ...base, roleId: "" })).toEqual({ role_id: "Seleccione un rol." });
    expect(validateAssignment({ ...base, scopeType: "branch" })).toEqual({ scope_id: "Seleccione una sede." });
    expect(validateAssignment({ ...base, scopeType: "department" }).scope_id).toBe("Seleccione un departamento.");
    expect(validateAssignment({ ...base, validFrom: "2026-02-01", validTo: "2026-01-01" }).valid_to).toMatch(/anterior/);
    expect(validateAssignment({ ...base, validFrom: "2026-01-01" })).toEqual({});
  });
});

describe("rol", () => {
  const ok = { code: " ger-1 ", name: " Gerente ", description: " ", permissions: ["b.x.read", "a.x.read", "a.x.read"] };
  it("payload normalizado: código en mayúsculas, sin descripción vacía y permisos únicos y ordenados", () => {
    expect(buildRolePayload(ok)).toEqual({ code: "GER-1", name: "Gerente", permissions: ["a.x.read", "b.x.read"] });
    expect(buildRolePayload({ ...ok, description: "Texto" }).description).toBe("Texto");
  });
  it("validación de código, nombre y cantidad de permisos", () => {
    expect(validateRole(ok)).toEqual({});
    expect(validateRole({ ...ok, code: "" }).code).toBeDefined();
    expect(validateRole({ ...ok, code: "-X" }).code).toMatch(/mayúsculas/);
    expect(validateRole({ ...ok, name: "" }).name).toBeDefined();
    expect(validateRole({ ...ok, permissions: [] }).permissions).toBe("Seleccione al menos un permiso.");
    const many = Array.from({ length: 201 }, (_, i) => `m.r.a${i}`);
    expect(validateRole({ ...ok, permissions: many }).permissions).toMatch(/200/);
    expect(validateRole({ ...ok, permissions: many.slice(0, 200) })).toEqual({});
  });
  it("conteo de permisos", () => {
    expect(permissionCountText(1)).toBe("1 permiso");
    expect(permissionCountText(3)).toBe("3 permisos");
  });
});

describe("resumen de empleado", () => {
  it("normaliza el registro de la API y arma la etiqueta sin reconstruirla desde texto", () => {
    const summary = toEmployeeSummary({ id: "e1", code: "EMP-1", first_name: "Ana", last_name: "Ejemplo · Perez" });
    expect(summary).toEqual({ id: "e1", code: "EMP-1", name: "Ana Ejemplo · Perez" });
    expect(employeeOptionLabel(summary)).toBe("EMP-1 · Ana Ejemplo · Perez");
  });
});
