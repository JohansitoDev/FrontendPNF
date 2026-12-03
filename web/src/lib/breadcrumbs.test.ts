import { describe, expect, it } from "vitest";

import { breadcrumbsFor } from "./breadcrumbs";

describe("migas de pan", () => {
  it("Inicio es solo el título", () => {
    expect(breadcrumbsFor("/")).toEqual([{ label: "Inicio" }]);
  });
  it("rutas simples cuelgan de Inicio", () => {
    expect(breadcrumbsFor("/perfil")).toEqual([{ label: "Inicio", href: "/" }, { label: "Mi perfil" }]);
    expect(breadcrumbsFor("/novedades").at(-1)).toEqual({ label: "Novedades" });
  });
  it("Organización no es una página: no lleva enlace", () => {
    expect(breadcrumbsFor("/organizacion/empleados")).toEqual([
      { label: "Inicio", href: "/" },
      { label: "Organización" },
      { label: "Empleados" },
    ]);
  });
  it("Catálogo y Organización enlazan al listado desde «Nuevo» y el detalle", () => {
    expect(breadcrumbsFor("/catalogo/rubros")).toEqual([
      { label: "Inicio", href: "/" },
      { label: "Catálogo" },
      { label: "Rubros" },
    ]);
    expect(breadcrumbsFor("/catalogo/modelos/nuevo")).toEqual([
      { label: "Inicio", href: "/" },
      { label: "Catálogo" },
      { label: "Modelos", href: "/catalogo/modelos" },
      { label: "Nuevo" },
    ]);
    expect(breadcrumbsFor("/organizacion/sedes/0190?creado=1").at(-1)).toEqual({ label: "Detalle" });
    expect(breadcrumbsFor("/organizacion/sedes/0190").at(-2)).toEqual({ label: "Sedes", href: "/organizacion/sedes" });
  });
  it("Administración no es una página; Auditoría cuelga de Inicio", () => {
    expect(breadcrumbsFor("/administracion/usuarios")).toEqual([{ label: "Inicio", href: "/" }, { label: "Administración" }, { label: "Usuarios" }]);
    expect(breadcrumbsFor("/administracion/roles/nuevo").slice(-2)).toEqual([{ label: "Roles", href: "/administracion/roles" }, { label: "Nuevo" }]);
    expect(breadcrumbsFor("/administracion/usuarios/0190").at(-1)).toEqual({ label: "Detalle" });
    expect(breadcrumbsFor("/auditoria?outcome=denied")).toEqual([{ label: "Inicio", href: "/" }, { label: "Auditoría" }]);
  });
  it("Flujos de aprobación: listado, alta, detalle, versión y edición del borrador", () => {
    const list = { label: "Flujos de aprobación", href: "/administracion/flujos" };
    const base = [{ label: "Inicio", href: "/" }, { label: "Administración" }];
    expect(breadcrumbsFor("/administracion/flujos")).toEqual([...base, { label: "Flujos de aprobación" }]);
    expect(breadcrumbsFor("/administracion/flujos/nuevo")).toEqual([...base, list, { label: "Nuevo" }]);
    expect(breadcrumbsFor("/administracion/flujos/d1")).toEqual([...base, list, { label: "Detalle" }]);
    expect(breadcrumbsFor("/administracion/flujos/d1/versiones/v1?creado=1")).toEqual([...base, list, { label: "Detalle", href: "/administracion/flujos/d1" }, { label: "Versión" }]);
    expect(breadcrumbsFor("/administracion/flujos/d1/versiones/v1/editar")).toEqual([
      ...base,
      list,
      { label: "Detalle", href: "/administracion/flujos/d1" },
      { label: "Versión", href: "/administracion/flujos/d1/versiones/v1" },
      { label: "Editar borrador" },
    ]);
  });
  it("el detalle de una tarea enlaza a la Bandeja e ignora la consulta", () => {
    expect(breadcrumbsFor("/bandeja/0190?x=1")).toEqual([
      { label: "Inicio", href: "/" },
      { label: "Bandeja de aprobación", href: "/bandeja" },
      { label: "Detalle de tarea" },
    ]);
    expect(breadcrumbsFor("/bandeja?definition_code=A").at(-1)).toEqual({ label: "Bandeja de aprobación" });
  });
});
