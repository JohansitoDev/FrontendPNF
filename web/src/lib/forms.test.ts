import { describe, expect, it } from "vitest";

import { findResource, permissionsOf, RESOURCES } from "./admin-resources";
import {
  buildCreatePayload,
  buildPatchPayload,
  fieldErrorsFromProblem,
  firstErrorField,
  initialValues,
  validateForm,
} from "./forms";
import type { Problem } from "./problem";

const def = (group: "catalogo" | "organizacion", slug: string) => {
  const found = findResource(group, slug);
  if (!found) throw new Error(`sin recurso ${slug}`);
  return found;
};

const problem = (overrides: Partial<Problem>): Problem => ({
  type: "about:blank",
  title: "",
  status: 422,
  detail: "",
  correlationId: null,
  errors: [],
  ...overrides,
});

describe("valores iniciales", () => {
  it("convierte null y ausentes en cadena vacía y aplica los valores por defecto solo al crear", () => {
    const rubric = def("catalogo", "rubros");
    expect(initialValues(rubric, { code: "R-1", name: "Rubro", description: null, parent_id: null })).toEqual({
      code: "R-1",
      name: "Rubro",
      parent_id: "",
      description: "",
    });
    expect(initialValues(rubric, undefined, { parent_id: "abc" }).parent_id).toBe("abc");
  });
});

describe("validación de conveniencia", () => {
  const rubric = def("catalogo", "rubros");

  it("exige código y nombre al crear y valida el formato del código", () => {
    expect(validateForm(rubric, { code: "", name: "", parent_id: "", description: "" }, "create")).toEqual({
      code: "Código es obligatorio.",
      name: "Nombre es obligatorio.",
    });
    expect(validateForm(rubric, { code: "x y", name: "N", parent_id: "", description: "" }, "create").code).toMatch(/mayúsculas/);
    expect(validateForm(rubric, { code: "rub-1", name: "N", parent_id: "", description: "" }, "create")).toEqual({});
  });

  it("en edición no valida el código inmutable", () => {
    expect(validateForm(rubric, { code: "", name: "N", parent_id: "", description: "" }, "edit")).toEqual({});
  });

  it("valida longitudes, correo y selects obligatorios", () => {
    const model = def("catalogo", "modelos");
    expect(validateForm(model, { code: "M-1", name: "N", brand_id: "", description: "" }, "create")).toEqual({
      brand_id: "Seleccione marca.",
    });
    const employee = def("organizacion", "empleados");
    const base = { code: "E-1", first_name: "Ana", last_name: "Prueba", email: "", external_id: "" };
    expect(validateForm(employee, { ...base, email: "no-es-correo" }, "create").email).toMatch(/Correo/);
    expect(validateForm(employee, { ...base, first_name: "A".repeat(101) }, "create").first_name).toMatch(/Máximo 100/);
    expect(validateForm(employee, { ...base, email: "ana@example.test" }, "create")).toEqual({});
  });
});

describe("payload de creación", () => {
  it("omite los opcionales vacíos, recorta espacios y pasa el código a mayúsculas", () => {
    const rubric = def("catalogo", "rubros");
    expect(buildCreatePayload(rubric, { code: " rub-1 ", name: "  Nombre ", parent_id: "", description: "  " })).toEqual({
      code: "RUB-1",
      name: "Nombre",
    });
    expect(buildCreatePayload(rubric, { code: "SUB-1", name: "Sub", parent_id: "p-1", description: "Texto" })).toEqual({
      code: "SUB-1",
      name: "Sub",
      parent_id: "p-1",
      description: "Texto",
    });
  });
});

describe("payload de PATCH solo con campos cambiados", () => {
  const rubric = def("catalogo", "rubros");
  const original = { code: "R-1", name: "Rubro", description: "Texto", parent_id: "p-1" };
  const same = { code: "R-1", name: "Rubro", description: "Texto", parent_id: "p-1" };

  it("sin cambios devuelve un objeto vacío (no se envía nada)", () => {
    expect(buildPatchPayload(rubric, original, same)).toEqual({});
    expect(buildPatchPayload(rubric, original, { ...same, name: "  Rubro  " })).toEqual({});
  });

  it("envía solo lo que cambió y nunca el código", () => {
    expect(buildPatchPayload(rubric, original, { ...same, code: "OTRO", name: "Nuevo" })).toEqual({ name: "Nuevo" });
  });

  it("un opcional vaciado se envía como null (borrar descripción, volver raíz)", () => {
    expect(buildPatchPayload(rubric, original, { ...same, description: "", parent_id: "" })).toEqual({
      description: null,
      parent_id: null,
    });
    expect(buildPatchPayload(rubric, { ...original, description: null }, { ...same, description: "" })).toEqual({});
  });

  it("un obligatorio vaciado no se envía (lo detiene la validación)", () => {
    expect(buildPatchPayload(rubric, original, { ...same, name: "" })).toEqual({});
  });

  it("no envía los campos inmutables: marca del modelo, sede, referencia externa", () => {
    const model = def("catalogo", "modelos");
    expect(buildPatchPayload(model, { code: "M", name: "A", brand_id: "b1" }, { code: "M", name: "A", brand_id: "b2", description: "" })).toEqual({});
    const employee = def("organizacion", "empleados");
    const values = { code: "E", first_name: "Ana", last_name: "P", email: "", external_id: "HR-9" };
    expect(buildPatchPayload(employee, { first_name: "Ana", last_name: "P", email: null, external_id: "HR-1" }, values)).toEqual({});
    expect(buildPatchPayload(employee, { first_name: "Ana", last_name: "P", email: "a@example.test" }, values)).toEqual({ email: null });
  });

  it("una ubicación puede cambiar padre y tipo pero no su sede", () => {
    const location = def("organizacion", "ubicaciones");
    const before = { code: "U", name: "U", branch_id: "s1", parent_id: null, kind: "piso" };
    expect(buildPatchPayload(location, before, { code: "U", name: "U", branch_id: "s2", parent_id: "u2", kind: "" })).toEqual({
      parent_id: "u2",
      kind: null,
    });
  });
});

describe("errores por campo desde Problem Details", () => {
  const rubric = def("catalogo", "rubros");

  it("mapea los errores de validación 422 por el último segmento de la ruta", () => {
    const errors = fieldErrorsFromProblem(
      rubric,
      problem({ errors: [{ field: "body.name", message: "Texto demasiado largo." }, { field: "body.desconocido", message: "x" }] }),
    );
    expect(errors).toEqual({ name: "Texto demasiado largo." });
  });

  it("asocia los conflictos 409 con su campo", () => {
    expect(fieldErrorsFromProblem(rubric, problem({ status: 409, type: "/problems/duplicate-code" })).code).toMatch(/código/);
    expect(fieldErrorsFromProblem(rubric, problem({ status: 409, type: "/problems/duplicate-name" })).name).toMatch(/nombre/);
    expect(fieldErrorsFromProblem(def("catalogo", "unidades"), problem({ status: 409, type: "/problems/duplicate-symbol" })).symbol).toMatch(/símbolo/);
    expect(fieldErrorsFromProblem(rubric, problem({ status: 409, type: "/problems/hierarchy-cycle" })).parent_id).toMatch(/ciclo/);
    // El recurso sin ese campo (la sede no tiene padre) no inventa un error de campo.
    expect(fieldErrorsFromProblem(def("organizacion", "sedes"), problem({ status: 409, type: "/problems/hierarchy-cycle" }))).toEqual({});
  });

  it("una referencia no válida señala el padre o, al crear, la marca o la sede", () => {
    const invalid = problem({ type: "/problems/invalid-reference" });
    expect(fieldErrorsFromProblem(rubric, invalid, "edit").parent_id).toBeDefined();
    expect(fieldErrorsFromProblem(def("catalogo", "modelos"), invalid, "create").brand_id).toBeDefined();
    expect(fieldErrorsFromProblem(def("organizacion", "ubicaciones"), invalid, "create", { parent_id: "u1" }).parent_id).toBeDefined();
    expect(fieldErrorsFromProblem(def("organizacion", "ubicaciones"), invalid, "create", { parent_id: "" }).branch_id).toBeDefined();
  });

  it("devuelve el primer campo con error en el orden del formulario", () => {
    expect(firstErrorField(rubric, { description: "x", name: "y" })).toBe("name");
    expect(firstErrorField(rubric, {})).toBeNull();
  });
});

describe("registro de recursos y permisos", () => {
  it("cada recurso tiene ruta única, permiso y campos con código inmutable", () => {
    const slugs = RESOURCES.map((r) => `${r.group}/${r.slug}`);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const resource of RESOURCES) {
      expect(resource.fields[0]).toMatchObject({ name: "code", immutable: true, isCode: true });
      expect(resource.permission).toMatch(/^(catalog|organization)\.[a-z_]+$/);
    }
  });

  it("los botones dependen del permiso exacto de cada acción", () => {
    const rubric = def("catalogo", "rubros");
    expect(permissionsOf(rubric, [])).toEqual({ read: false, create: false, update: false });
    expect(permissionsOf(rubric, [{ permission: "catalog.rubric.read" }, { permission: "catalog.rubric.create" }])).toEqual({
      read: true,
      create: true,
      update: false,
    });
    expect(permissionsOf(rubric, [{ permission: "catalog.brand.update" }]).update).toBe(false);
  });
});
