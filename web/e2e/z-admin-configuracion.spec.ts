/**
 * Configuración compartida (fase 02, U1): formatos de código, monedas, tasas de impuesto y redondeo.
 * Crear, editar, desactivar, solape de vigencias rechazado y política de redondeo con If-Match, con axe.
 * Corre al final (prefijo `z-`) sobre el realm limpio de `run-local.sh`: no hay valores precargados.
 */
import { expect } from "@playwright/test";

import { ADMIN_STATE, expectNoA11yViolations, setTheme, test } from "./helpers";

test.use({ storageState: ADMIN_STATE, expectedStatuses: [409, 412, 422] }); // duplicados y solapes se provocan a propósito
test.describe.configure({ mode: "serial" });

const SUFFIX = Date.now().toString(36).toUpperCase().slice(-5);
const YEAR = new Date().getFullYear();
const BASE = "/administracion/configuracion";

test("el menú muestra «Configuración» y cada pantalla advierte de la fuente oficial", async ({ page }) => {
  await page.goto(`${BASE}/formatos-de-codigo`);
  const nav = page.getByRole("navigation", { name: "Navegación principal" });
  await expect(nav.getByRole("heading", { name: "Configuración" })).toBeVisible();
  for (const name of ["Formatos de código", "Monedas", "Tasas de impuesto", "Redondeo"]) {
    await expect(nav.getByRole("link", { name })).toBeVisible();
  }
  for (const [slug, title] of [
    ["formatos-de-codigo", "Formatos de código"],
    ["monedas", "Monedas"],
    ["impuestos", "Tasas de impuesto"],
  ] as const) {
    await page.goto(`${BASE}/${slug}`);
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(page.getByTestId("aviso-fuente-oficial")).toContainText("fuente oficial validada");
    await expect(page.getByTestId("sin-resultados")).toContainText("El sistema no trae valores por defecto");
  }
  await expectNoA11yViolations(page);
});

test("formatos de código: crear, prefijo duplicado, editar y ejemplo del código", async ({ page, context, baseURL }) => {
  const scope = `e2e.doc${SUFFIX.toLowerCase()}`;
  const prefix = `E2E${SUFFIX}`;
  await page.goto(`${BASE}/formatos-de-codigo`);
  await page.getByTestId("boton-nuevo").click();
  await expect(page.getByRole("heading", { level: 2, name: "Nuevo formato de código" })).toBeVisible();
  await expectNoA11yViolations(page);

  await page.getByTestId("guardar").click(); // validación de conveniencia
  await expect(page.getByText("Ámbito es obligatorio.")).toBeVisible();
  await expect(page.getByLabel("Ámbito (obligatorio)")).toBeFocused();

  await page.getByLabel("Ámbito (obligatorio)").fill(scope);
  await page.getByLabel("Prefijo (obligatorio)").fill(prefix.toLowerCase());
  await expect(page.getByLabel("Prefijo (obligatorio)")).toHaveValue(prefix);
  await page.getByLabel("Periodo (obligatorio)").selectOption("year");
  await page.getByLabel("Dígitos del número (obligatorio)").fill("3");
  await page.getByTestId("guardar").click();
  await expect(page.getByText("Ingrese un número entero entre 4 y 10.")).toBeVisible();
  await page.getByLabel("Dígitos del número (obligatorio)").fill("6");
  await page.getByTestId("guardar").click();

  await expect(page.getByTestId("aviso-exito")).toContainText("Formato de código creado.");
  const row = page.getByTestId(`fila-${scope}-`);
  await expect(row).toContainText(prefix);
  await expect(row).toContainText("Con año");
  await expect(row).toContainText(`${prefix}-${YEAR}-000001`);

  // El mismo prefijo en otro ámbito se rechaza (409) junto al campo.
  await page.getByTestId("boton-nuevo").click();
  await page.getByLabel("Ámbito (obligatorio)").fill(`${scope}.otro`);
  await page.getByLabel("Prefijo (obligatorio)").fill(prefix);
  await page.getByLabel("Periodo (obligatorio)").selectOption("none");
  await page.getByLabel("Dígitos del número (obligatorio)").fill("4");
  await page.getByTestId("guardar").click();
  await expect(page.getByText("Ya existe un formato con ese prefijo.")).toBeVisible();
  await page.getByRole("button", { name: "Cancelar" }).click();

  // Editar: el ámbito es de solo lectura; cambiar los dígitos actualiza el ejemplo.
  await row.getByRole("button", { name: /Editar/ }).click();
  await expect(page.getByTestId("valor-scope")).toHaveText(scope);
  await page.getByLabel("Dígitos del número (obligatorio)").fill("8");
  await page.getByTestId("guardar").click();
  await expect(page.getByTestId("aviso-exito")).toContainText("Formato de código actualizado.");
  await expect(row).toContainText(`${prefix}-${YEAR}-00000001`);
  await expectNoA11yViolations(page);
  await setTheme(context, baseURL ?? "", "dark");
  await page.reload();
  await expectNoA11yViolations(page);
  await setTheme(context, baseURL ?? "", "light");
});

test("monedas: crear, editar los decimales y desactivar con confirmación", async ({ page }) => {
  await page.goto(`${BASE}/monedas`);
  await page.getByTestId("boton-nuevo").click();
  await page.getByLabel("Código ISO (obligatorio)").fill("xts");
  await expect(page.getByLabel("Código ISO (obligatorio)")).toHaveValue("XTS");
  await page.getByLabel("Nombre (obligatorio)").fill("Moneda sintética");
  await page.getByLabel("Decimales (obligatorio)").selectOption("2");
  await page.getByTestId("guardar").click();
  await expect(page.getByTestId("aviso-exito")).toContainText("Moneda creada.");
  const row = page.getByTestId("fila-XTS-");
  await expect(row).toContainText("Moneda sintética");
  await expect(row).toContainText("Activo");

  await page.getByTestId("boton-nuevo").click(); // duplicado
  await page.getByLabel("Código ISO (obligatorio)").fill("XTS");
  await page.getByLabel("Nombre (obligatorio)").fill("Otra");
  await page.getByLabel("Decimales (obligatorio)").selectOption("0");
  await page.getByTestId("guardar").click();
  await expect(page.getByText("Ya existe un registro con ese código.")).toBeVisible();
  await page.getByRole("button", { name: "Cancelar" }).click();

  await row.getByRole("button", { name: /Editar/ }).click();
  await page.getByLabel("Decimales (obligatorio)").selectOption("3");
  await page.getByTestId("guardar").click();
  await expect(page.getByTestId("aviso-exito")).toContainText("Moneda actualizada.");
  await expect(row).toContainText("3");

  await row.getByRole("button", { name: /Editar/ }).click();
  await page.getByRole("button", { name: "Desactivar" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Desactivar" }).click();
  await expect(page.getByTestId("aviso-exito")).toContainText("Moneda desactivada.");
  await expect(row).toContainText("Inactivo");
  await expectNoA11yViolations(page);
});

test("tasas de impuesto: vigencias sin solape y cierre de vigencia", async ({ page }) => {
  const code = `T-E2E-${SUFFIX}`;
  const fill = async (from: string, to: string, rate: string) => {
    await page.getByTestId("boton-nuevo").click();
    await page.getByLabel("Código (obligatorio)").fill(code);
    await page.getByLabel("Nombre (obligatorio)").fill("Tasa sintética");
    await page.getByLabel("Porcentaje (obligatorio)").fill(rate);
    await page.getByLabel("Vigente desde (obligatorio)").fill(from);
    if (to) await page.getByLabel("Vigente hasta").fill(to);
    await page.getByTestId("guardar").click();
  };
  await page.goto(`${BASE}/impuestos`);

  await fill("2031-01-01", "", "101"); // validación de conveniencia
  await expect(page.getByText("El porcentaje no puede superar 100.")).toBeVisible();
  await page.getByLabel("Porcentaje (obligatorio)").fill("12.5");
  await page.getByLabel("Vigente hasta").fill("2030-12-31");
  await page.getByTestId("guardar").click();
  await expect(page.getByText("La fecha de fin no puede ser anterior a la de inicio.")).toBeVisible();
  await page.getByLabel("Vigente hasta").fill("2031-06-30");
  await page.getByTestId("guardar").click();
  await expect(page.getByTestId("aviso-exito")).toContainText("Tasa de impuesto creada.");
  const first = page.getByTestId(`fila-${code}-2031-01-01`);
  await expect(first).toContainText("12.5 %");
  await expect(first).toContainText("2031-06-30");

  // Un solape con la vigencia activa se rechaza (409) y el mensaje queda junto a «Vigente desde».
  await fill("2031-06-30", "", "7");
  await expect(page.locator("#cfg-valid_from-error")).toContainText("se solapa con otra tasa activa");
  await expect(page.getByTestId("error-formulario")).toBeVisible();
  await page.getByLabel("Vigente desde (obligatorio)").fill("2031-07-01");
  await page.getByTestId("guardar").click();
  await expect(page.getByTestId("aviso-exito")).toContainText("Tasa de impuesto creada.");
  const second = page.getByTestId(`fila-${code}-2031-07-01`);
  await expect(second).toContainText("7 %");
  await expect(second).toContainText("Sin fin");

  // Reabrir la primera vigencia la solaparía con la segunda; el porcentaje y el inicio no se editan.
  await first.getByRole("button", { name: /Editar/ }).click();
  await expect(page.getByTestId("valor-rate_percent")).toHaveText("12.5 %");
  await expect(page.getByTestId("valor-valid_from")).toHaveText("2031-01-01");
  await page.getByLabel("Vigente hasta").fill("");
  await page.getByTestId("guardar").click();
  await expect(page.locator("#cfg-valid_to-error")).toContainText("se solapa con otra tasa activa");
  await page.getByLabel("Vigente hasta").fill("2031-03-31"); // acortar sí es válido
  await page.getByTestId("guardar").click();
  await expect(page.getByTestId("aviso-exito")).toContainText("Tasa de impuesto actualizada.");
  await expect(first).toContainText("2031-03-31");
  await expectNoA11yViolations(page);
});

test("redondeo: definir, modificar con If-Match y recargar", async ({ page }) => {
  await page.goto(`${BASE}/redondeo`);
  await expect(page.getByRole("heading", { level: 1, name: "Política de redondeo" })).toBeVisible();
  await expect(page.getByTestId("aviso-fuente-oficial")).toBeVisible();
  await expect(page.getByTestId("sin-politica")).toBeVisible();
  await expectNoA11yViolations(page);

  await page.getByTestId("guardar").click();
  await expect(page.getByText("Seleccione el modo de redondeo.")).toBeVisible();
  await expect(page.getByLabel("Modo de redondeo (obligatorio)")).toBeFocused();

  await page.getByLabel("Modo de redondeo (obligatorio)").selectOption("ROUND_HALF_EVEN");
  await page.getByLabel("Se aplica a (obligatorio)").selectOption("line");
  await page.getByTestId("guardar").click();
  await expect(page.getByTestId("aviso-exito")).toContainText("Política de redondeo creada.");

  await page.reload();
  await expect(page.getByTestId("sin-politica")).toHaveCount(0);
  await expect(page.getByLabel("Modo de redondeo (obligatorio)")).toHaveValue("ROUND_HALF_EVEN");
  await page.getByLabel("Se aplica a (obligatorio)").selectOption("total");
  await page.getByTestId("guardar").click();
  await expect(page.getByTestId("aviso-exito")).toContainText("Política de redondeo actualizada.");
  await page.reload();
  await expect(page.getByLabel("Se aplica a (obligatorio)")).toHaveValue("total");
  await expectNoA11yViolations(page);
});
