import { describe, expect, it } from "vitest";

import { groupPermissionCodes, groupPermissions, hasPermissionLabel, moduleLabel, permissionLabel } from "./labels";

const grant = (permission: string, scope_type = "institution") => ({ permission, scope_type });

describe("etiquetas de permisos", () => {
  it("traduce permisos conocidos y devuelve el código si no hay etiqueta", () => {
    expect(permissionLabel("organization.branch.read")).toBe("Consultar sedes");
    expect(permissionLabel("catalog.rubric.update")).toBe("Modificar rubros");
    expect(permissionLabel("algo.nuevo.leer")).toBe("algo.nuevo.leer");
    expect(hasPermissionLabel("workflow.task.decide")).toBe(true);
    expect(hasPermissionLabel("algo.nuevo.leer")).toBe(false);
    expect(moduleLabel("workflow.task.read")).toBe("Trámites y aprobaciones");
  });

  it("todos los permisos sembrados por la API tienen etiqueta en español", () => {
    const seeded = [
      "organization.institution.read", "organization.branch.read", "organization.branch.create", "organization.branch.update",
      "organization.department.read", "organization.department.create", "organization.department.update",
      "organization.location.read", "organization.location.create", "organization.location.update", "organization.employee.read",
      "organization.employee.create", "organization.employee.update", "organization.assignment.create",
      "identity.user.read", "identity.user.update", "identity.role.read", "identity.role.create",
      "identity.user_role.assign", "identity.user_role.revoke", "identity.permission.read", "audit.event.read",
      "workflow.task.read", "workflow.task.decide", "workflow.definition.read", "workflow.definition.create",
      "workflow.definition.update", "workflow.definition.publish",
      ...["rubric", "category", "unit", "brand", "model"].flatMap((r) => ["read", "create", "update"].map((a) => `catalog.${r}.${a}`)),
    ];
    expect(seeded.filter((code) => !hasPermissionLabel(code))).toEqual([]);
  });
});

describe("permisos agrupados por módulo", () => {
  it("agrupa, ordena los módulos y deja el código técnico como dato secundario", () => {
    const groups = groupPermissions([
      grant("workflow.task.decide"),
      grant("organization.employee.read"),
      grant("organization.branch.read", "branch"),
      grant("audit.event.read"),
    ]);
    expect(groups.map((g) => g.label)).toEqual(["Organización", "Trámites y aprobaciones", "Auditoría"]);
    expect(groups[0]?.items).toEqual([
      { code: "organization.employee.read", label: "Consultar empleados", scope: "Toda la institución" },
      { code: "organization.branch.read", label: "Consultar sedes", scope: "Una sede" },
    ]);
  });

  it("no repite el mismo permiso con el mismo alcance y deja los módulos desconocidos al final", () => {
    const groups = groupPermissions([grant("zeta.cosa.ver"), grant("organization.branch.read"), grant("organization.branch.read")]);
    expect(groups.map((g) => g.module)).toEqual(["organization", "zeta"]);
    expect(groups[0]?.items).toHaveLength(1);
    expect(groups[1]?.items[0]?.label).toBe("zeta.cosa.ver");
  });

  it("sin permisos no hay grupos", () => {
    expect(groupPermissions([])).toEqual([]);
  });
});

describe("permisos de un rol agrupados por módulo", () => {
  it("agrupa sin duplicados, ordena módulos y usa la descripción del catálogo si falta la etiqueta", () => {
    const groups = groupPermissionCodes(["audit.event.read", "catalog.rubric.read", "organization.branch.read", "organization.branch.read", "nuevo.recurso.leer"], {
      "nuevo.recurso.leer": "Leer lo nuevo",
    });
    expect(groups.map((g) => g.module)).toEqual(["organization", "catalog", "audit", "nuevo"]);
    expect(groups[0]?.items).toEqual([{ code: "organization.branch.read", label: "Consultar sedes" }]);
    expect(groups[3]?.items).toEqual([{ code: "nuevo.recurso.leer", label: "Leer lo nuevo" }]);
    expect(groupPermissionCodes(["x.y.z"])[0]?.items[0]?.label).toBe("x.y.z");
  });
});
