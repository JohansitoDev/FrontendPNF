import { describe, expect, it } from "vitest";

import { breadcrumbsFor } from "./breadcrumbs";
import { buildMenu } from "./menu";
import type { Problem } from "./problem";
import {
  buildSettingsCreatePayload,
  buildSettingsPatchPayload,
  cellText,
  codeExample,
  displayPercent,
  findSettingsResource,
  initialValues,
  OFFICIAL_SOURCE_WARNING,
  settingsFieldErrors,
  settingsPermissions,
  validateSettingsForm,
  type SettingsResource,
} from "./settings";

const resource = (slug: string): SettingsResource => {
  const found = findSettingsResource(slug);
  if (!found) throw new Error(`sin recurso ${slug}`);
  return found;
};
const problem = (overrides: Partial<Problem>): Problem => ({ type: "about:blank", title: "", status: 422, detail: "", correlationId: null, errors: [], ...overrides });

describe("formatos de código", () => {
  const def = resource("formatos-de-codigo");
  const valid = { scope: "mod.documento", prefix: "ab1", period_kind: "year", width: "6" };

  it("valida ámbito, prefijo, periodo y dígitos", () => {
    expect(validateSettingsForm(def, valid, "create")).toEqual({});
    expect(validateSettingsForm(def, { ...valid, scope: "Mod.doc" }, "create")).toEqual({});
    expect(validateSettingsForm(def, { ...valid, scope: "mod doc" }, "create").scope).toBeTruthy();
    expect(validateSettingsForm(def, { ...valid, prefix: "1AB" }, "create").prefix).toBeTruthy();
    expect(validateSettingsForm(def, { ...valid, prefix: "ABCDEFGHIJK" }, "create").prefix).toBeTruthy();
    expect(validateSettingsForm(def, { ...valid, period_kind: "mes" }, "create").period_kind).toBeTruthy();
    for (const width of ["3", "11", "x", "4.5", ""]) expect(validateSettingsForm(def, { ...valid, width }, "create").width).toBeTruthy();
    expect(validateSettingsForm(def, { ...valid, width: "4" }, "create").width).toBeUndefined();
    expect(validateSettingsForm(def, { ...valid, width: "10" }, "create").width).toBeUndefined();
  });

  it("normaliza y envía los números como enteros; el ámbito no se edita", () => {
    expect(buildSettingsCreatePayload(def, valid)).toEqual({ scope: "mod.documento", prefix: "AB1", period_kind: "year", width: 6 });
    const original = { scope: "mod.documento", prefix: "AB1", period_kind: "year", width: 6 };
    expect(buildSettingsPatchPayload(def, original, initialValues(def, original))).toEqual({});
    expect(buildSettingsPatchPayload(def, original, { ...initialValues(def, original), prefix: "xyz", width: "8", scope: "otro.x" })).toEqual({ prefix: "XYZ", width: 8 });
    // En edición no se valida el ámbito (inmutable).
    expect(validateSettingsForm(def, { ...valid, scope: "" }, "edit")).toEqual({});
  });

  it("muestra un ejemplo del código y lo marca como ilustrativo", () => {
    expect(codeExample("AB", "none", 4, 2026)).toBe("AB-0001");
    expect(codeExample("AB", "year", 6, 2026)).toBe("AB-2026-000001");
    expect(cellText(def, "example", { prefix: "AB", period_kind: "year", width: 5 }, 2026)).toBe("AB-2026-00001");
    expect(cellText(def, "period_kind", { period_kind: "none" }, 2026)).toBe("Sin periodo");
  });

  it("asigna los conflictos 409 a su campo", () => {
    expect(settingsFieldErrors(def, problem({ status: 409, type: "/problems/duplicate-scope" }), "create").scope).toBeTruthy();
    expect(settingsFieldErrors(def, problem({ status: 409, type: "/problems/duplicate-prefix" }), "edit").prefix).toBeTruthy();
    expect(settingsFieldErrors(def, problem({ errors: [{ field: "body.width", message: "Muy ancho" }] }), "edit")).toEqual({ width: "Muy ancho" });
    expect(settingsFieldErrors(def, problem({ status: 409, type: "/problems/otra-cosa" }), "edit")).toEqual({});
  });
});

describe("monedas", () => {
  const def = resource("monedas");
  it("valida el código ISO y los decimales", () => {
    expect(validateSettingsForm(def, { code: "xts", name: "Moneda", minor_units: "2" }, "create")).toEqual({});
    expect(validateSettingsForm(def, { code: "XT", name: "Moneda", minor_units: "2" }, "create").code).toBeTruthy();
    expect(validateSettingsForm(def, { code: "XTS", name: " ", minor_units: "2" }, "create").name).toBeTruthy();
    expect(validateSettingsForm(def, { code: "XTS", name: "M", minor_units: "5" }, "create").minor_units).toBeTruthy();
    expect(buildSettingsCreatePayload(def, { code: "xts", name: " Moneda ", minor_units: "0" })).toEqual({ code: "XTS", name: "Moneda", minor_units: 0 });
  });
  it("el PATCH solo lleva lo editable y cambiado", () => {
    const original = { code: "XTS", name: "Moneda", minor_units: 2, status: "active" };
    expect(buildSettingsPatchPayload(def, original, { code: "XTT", name: "Moneda", minor_units: "2" })).toEqual({});
    expect(buildSettingsPatchPayload(def, original, { code: "XTS", name: "Otra", minor_units: "0" })).toEqual({ name: "Otra", minor_units: 0 });
  });
});

describe("tasas de impuesto", () => {
  const def = resource("impuestos");
  const valid = { code: "t-1", name: "Tasa", rate_percent: "12.5", valid_from: "2026-01-01", valid_to: "" };

  it("valida el porcentaje como texto decimal sin usar flotantes", () => {
    expect(validateSettingsForm(def, valid, "create")).toEqual({});
    for (const rate of ["100", "100.000000", "0", "0.000001", "99.999999"]) expect(validateSettingsForm(def, { ...valid, rate_percent: rate }, "create").rate_percent).toBeUndefined();
    for (const rate of ["100.000001", "101", "-1", "1,5", "1.1234567", "abc", ".5"]) expect(validateSettingsForm(def, { ...valid, rate_percent: rate }, "create").rate_percent, rate).toBeTruthy();
    expect(buildSettingsCreatePayload(def, valid).rate_percent).toBe("12.5"); // texto, no número
  });

  it("valida fechas y que el fin no preceda al inicio", () => {
    expect(validateSettingsForm(def, { ...valid, valid_from: "2026-13-01" }, "create").valid_from).toBeTruthy();
    expect(validateSettingsForm(def, { ...valid, valid_from: "" }, "create").valid_from).toBeTruthy();
    expect(validateSettingsForm(def, { ...valid, valid_to: "2025-12-31" }, "create").valid_to).toBeTruthy();
    expect(validateSettingsForm(def, { ...valid, valid_to: "2026-01-01" }, "create")).toEqual({});
    expect(buildSettingsCreatePayload(def, valid)).not.toHaveProperty("valid_to");
  });

  it("al editar solo se envían nombre y fin de vigencia; vaciar el fin lo abre", () => {
    const original = { code: "T-1", name: "Tasa", rate_percent: "12.500000", valid_from: "2026-01-01", valid_to: null, status: "active" };
    const values = { ...initialValues(def, original), rate_percent: "20", valid_from: "2020-01-01" };
    expect(buildSettingsPatchPayload(def, original, values)).toEqual({});
    expect(buildSettingsPatchPayload(def, original, { ...values, valid_to: "2026-06-30" })).toEqual({ valid_to: "2026-06-30" });
    const closed = { ...original, valid_to: "2026-06-30" };
    expect(buildSettingsPatchPayload(def, closed, { ...initialValues(def, closed), valid_to: "" })).toEqual({ valid_to: null });
    expect(validateSettingsForm(def, { ...initialValues(def, original), valid_to: "2025-01-01" }, "edit").valid_to).toBeTruthy();
  });

  it("muestra el porcentaje sin ceros finales y la vigencia abierta", () => {
    expect(displayPercent("12.500000")).toBe("12.5");
    expect(displayPercent("18.000000")).toBe("18");
    expect(displayPercent("7")).toBe("7");
    expect(cellText(def, "rate_percent", { rate_percent: "12.500000" }, 2026)).toBe("12.5 %");
    expect(cellText(def, "valid_to", { valid_to: null }, 2026)).toBe("Sin fin");
  });

  it("el solape se asigna a «Vigente desde» al crear y a «Vigente hasta» al editar", () => {
    const overlap = problem({ status: 409, type: "/problems/tax-rate-overlap" });
    expect(Object.keys(settingsFieldErrors(def, overlap, "create"))).toEqual(["valid_from"]);
    expect(Object.keys(settingsFieldErrors(def, overlap, "edit"))).toEqual(["valid_to"]);
  });
});

describe("permisos, menú y migas", () => {
  it("manage exige alcance de institución y read cualquier grant", () => {
    expect(settingsPermissions("currency", [{ permission: "settings.currency.read", scope_type: "branch" }])).toEqual({ read: true, manage: false });
    expect(settingsPermissions("currency", [{ permission: "settings.currency.manage", scope_type: "branch" }])).toEqual({ read: false, manage: false });
    expect(settingsPermissions("currency", [{ permission: "settings.currency.manage", scope_type: "institution" }]).manage).toBe(true);
    expect(settingsPermissions("rounding", [{ permission: "settings.currency.read", scope_type: "institution" }]).read).toBe(false);
  });

  it("el menú «Configuración» aparece solo con permisos .read, en orden", () => {
    expect(buildMenu([{ permission: "settings.currency.manage" }]).find((s) => s.label === "Configuración")).toBeUndefined();
    const menu = buildMenu([{ permission: "settings.rounding.read" }, { permission: "settings.code_format.read" }, { permission: "settings.currency.manage" }]);
    expect(menu.find((s) => s.label === "Configuración")?.links.map((l) => l.href)).toEqual([
      "/administracion/configuracion/formatos-de-codigo",
      "/administracion/configuracion/redondeo",
    ]);
  });

  it("migas de las pantallas de configuración", () => {
    expect(breadcrumbsFor("/administracion/configuracion/impuestos").map((c) => c.label)).toEqual(["Inicio", "Administración", "Configuración", "Tasas de impuesto"]);
  });

  it("la advertencia de fuente oficial está definida", () => {
    expect(OFFICIAL_SOURCE_WARNING).toMatch(/fuente oficial/);
  });
});

describe("accesos rápidos de Inicio", () => {
  it("la sección Configuración no genera accesos rápidos (Inicio debe caber sin scroll)", async () => {
    const { QUICK_ACCESS_EXCLUDED } = await import("./menu");
    expect(QUICK_ACCESS_EXCLUDED.has("Configuración")).toBe(true);
    expect(QUICK_ACCESS_EXCLUDED.has("Catálogo")).toBe(false);
  });
});

describe("revisión de U1", () => {
  it("el nombre de la moneda admite 100 caracteres, como la base de datos", () => {
    const def = resource("monedas");
    expect(validateSettingsForm(def, { code: "XTS", name: "N".repeat(100), minor_units: "2" }, "create").name).toBeUndefined();
    expect(validateSettingsForm(def, { code: "XTS", name: "N".repeat(101), minor_units: "2" }, "create").name).toBeTruthy();
  });
  it("el prefijo ya utilizado en otro ámbito se asigna al campo prefijo", () => {
    const errors = settingsFieldErrors(resource("formatos-de-codigo"), problem({ status: 409, type: "/problems/prefix-already-used" }), "edit");
    expect(Object.keys(errors)).toEqual(["prefix"]);
  });
  it("la etiqueta de ROUND_HALF_UP es «Mitad alejándose de cero»", async () => {
    const { ROUNDING_MODE_LABELS } = await import("./settings");
    expect(ROUNDING_MODE_LABELS.ROUND_HALF_UP).toBe("Mitad alejándose de cero");
  });
});
