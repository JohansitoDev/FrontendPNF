import { describe, expect, it } from "vitest";

import { buildMenu, isActive } from "./menu";

const grant = (permission: string) => ({ permission });

describe("menú lateral por permisos", () => {
  it("un usuario sin permisos solo ve Inicio y Mi perfil (sin Organización ni Bandeja)", () => {
    const menu = buildMenu([]);
    expect(menu.map((s) => s.label)).toEqual(["Cuenta"]);
    expect(menu.flatMap((s) => s.links.map((l) => l.href))).toEqual(["/", "/perfil"]);
  });

  it("muestra solo los enlaces de organización con permiso de lectura", () => {
    const menu = buildMenu([grant("organization.branch.read"), grant("organization.employee.read")]);
    const org = menu.find((s) => s.label === "Organización");
    expect(org?.links.map((l) => l.href)).toEqual(["/organizacion/sedes", "/organizacion/empleados"]);
    expect(menu.find((s) => s.label === "Trámites")).toBeUndefined();
  });

  it("los permisos de escritura no habilitan por sí solos la vista de lectura", () => {
    const menu = buildMenu([grant("organization.branch.create")]);
    expect(menu.find((s) => s.label === "Organización")).toBeUndefined();
  });

  it("muestra la Bandeja con workflow.task.read y no con workflow.task.decide solo", () => {
    expect(buildMenu([grant("workflow.task.read")]).some((s) => s.links.some((l) => l.href === "/bandeja"))).toBe(true);
    expect(buildMenu([grant("workflow.task.decide")]).some((s) => s.links.some((l) => l.href === "/bandeja"))).toBe(false);
  });

  it("la sección Catálogo aparece solo con permisos catalog.<recurso>.read, en orden", () => {
    expect(buildMenu([grant("catalog.rubric.create")]).find((s) => s.label === "Catálogo")).toBeUndefined();
    const menu = buildMenu([grant("catalog.model.read"), grant("catalog.rubric.read"), grant("catalog.brand.update")]);
    const catalog = menu.find((s) => s.label === "Catálogo");
    expect(catalog?.links.map((l) => l.href)).toEqual(["/catalogo/rubros", "/catalogo/modelos"]);
    expect(menu.map((s) => s.label)).toEqual(["Cuenta", "Catálogo"]);
  });

  it("el alcance del grant no cambia el menú y los duplicados no repiten enlaces", () => {
    const menu = buildMenu([grant("organization.branch.read"), grant("organization.branch.read")]);
    const links = menu.flatMap((s) => s.links.map((l) => l.href));
    expect(links.filter((h) => h === "/organizacion/sedes")).toHaveLength(1);
  });
});

describe("Administración y Auditoría", () => {
  it("cada entrada exige su permiso de lectura", () => {
    expect(buildMenu([grant("identity.user.update")]).some((s) => s.label === "Administración")).toBe(false);
    const menu = buildMenu([grant("identity.role.read"), grant("identity.user.read"), grant("audit.event.read")]);
    expect(menu.find((s) => s.label === "Administración")?.links.map((l) => l.href)).toEqual(["/administracion/usuarios", "/administracion/roles"]);
    expect(menu.find((s) => s.label === "Auditoría")?.links.map((l) => l.href)).toEqual(["/auditoria"]);
    expect(buildMenu([grant("identity.role.read")]).find((s) => s.label === "Auditoría")).toBeUndefined();
  });
});

describe("Flujos de aprobación", () => {
  it("aparece en Administración solo con workflow.definition.read, después de Roles", () => {
    expect(buildMenu([grant("workflow.definition.create"), grant("workflow.definition.publish")]).some((s) => s.label === "Administración")).toBe(false);
    const menu = buildMenu([grant("workflow.definition.read"), grant("identity.role.read")]);
    expect(menu.find((s) => s.label === "Administración")?.links.map((l) => [l.href, l.label])).toEqual([
      ["/administracion/roles", "Roles"],
      ["/administracion/flujos", "Flujos de aprobación"],
    ]);
  });
});

describe("enlace activo", () => {
  it("Inicio solo coincide exacto y el resto también por subrutas", () => {
    expect(isActive("/", "/")).toBe(true);
    expect(isActive("/", "/bandeja")).toBe(false);
    expect(isActive("/bandeja", "/bandeja/abc")).toBe(true);
    expect(isActive("/bandeja", "/bandeja?definition_code=X")).toBe(true);
    expect(isActive("/organizacion/sedes", "/organizacion/sedes-otro")).toBe(false);
  });
});
