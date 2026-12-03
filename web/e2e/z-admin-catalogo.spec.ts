/**
 * Administración del Catálogo (U12): crear y editar rubros (con subrubro), marcas y modelos,
 * desactivar y reactivar con confirmación, conflicto 412 y errores por campo. Los archivos `z-*`
 * corren al final (orden alfabético): crean registros y los specs anteriores cuentan la semilla.
 */
import { expect } from "@playwright/test";

import { ADMIN_STATE, expectNoA11yViolations, test } from "./helpers";

// 409 (duplicado), 412 (conflicto de versión) y 422 se provocan a propósito.
test.use({ storageState: ADMIN_STATE, expectedStatuses: [409, 412, 422] });

const SUFFIX = Date.now().toString(36).toUpperCase().slice(-5);

test.describe.configure({ mode: "serial" });

test.describe("rubros", () => {
  const root = { code: `E2E-R-${SUFFIX}`, name: `Rubro E2E ${SUFFIX}` };
  const child = { code: `E2E-S-${SUFFIX}`, name: `Subrubro E2E ${SUFFIX}` };

  test("crear un rubro y editarlo (If-Match) con mensajes de éxito", async ({ page }) => {
    await page.goto("/catalogo/rubros");
    await expect(page.getByRole("heading", { level: 1, name: "Rubros" })).toBeVisible();
    await expect(page.getByText("No hay registros todavía.")).toBeVisible();
    await page.getByTestId("boton-nuevo").click();
    await expect(page.getByRole("heading", { level: 1, name: "Nuevo rubro" })).toBeVisible();
    await expectNoA11yViolations(page);

    await page.getByLabel("Código (obligatorio)").fill(root.code.toLowerCase());
    await expect(page.getByLabel("Código (obligatorio)")).toHaveValue(root.code);
    await page.getByLabel("Nombre (obligatorio)").fill(root.name);
    await page.getByLabel("Descripción").fill("Descripción sintética.");
    await page.getByRole("button", { name: "Crear rubro" }).click();

    await expect(page).toHaveURL(/\/catalogo\/rubros\/[0-9a-f-]{36}\?creado=1$/);
    await expect(page.getByRole("heading", { level: 1, name: root.name })).toBeVisible();
    await expect(page.getByTestId("aviso-exito")).toContainText("Rubro creado.");
    await expect(page.getByTestId("valor-code")).toHaveText(root.code);
    await expect(page.getByTestId("estado-registro")).toHaveText("Activo");

    // Sin cambios no se envía nada.
    await page.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(page.getByTestId("aviso-exito")).toContainText("No hay cambios que guardar.");

    await page.getByLabel("Nombre (obligatorio)").fill(`${root.name} editado`);
    await page.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(page.getByTestId("aviso-exito")).toContainText("Cambios guardados.");
    await expect(page.getByRole("heading", { level: 1, name: `${root.name} editado` })).toBeVisible();
    await expectNoA11yViolations(page);
  });

  test("crear un subrubro desde el rubro, navegar por niveles y ver la ruta", async ({ page }) => {
    await page.goto("/catalogo/rubros");
    const table = page.getByRole("table", { name: "Rubros" });
    const row = table.getByRole("row").filter({ has: page.getByRole("link", { name: root.code, exact: true }) });
    await row.getByRole("link", { name: /Ver subrubros/ }).click();
    await expect(page).toHaveURL(/parent_id=/);
    await expect(page.getByTestId("ruta-rubros")).toContainText(`Subrubros de ${root.name} editado`);
    await expect(page.getByTestId("sin-resultados")).toContainText("no tiene subrubros");

    await page.getByTestId("boton-nuevo").click();
    await expect(page.getByRole("heading", { level: 1, name: "Nuevo subrubro" })).toBeVisible();
    await expect(page.getByLabel("Rubro padre")).toHaveValue(/[0-9a-f-]{36}/);
    await page.getByLabel("Código (obligatorio)").fill(child.code);
    await page.getByLabel("Nombre (obligatorio)").fill(child.name);
    await page.getByRole("button", { name: "Crear rubro" }).click();
    await expect(page.getByTestId("aviso-exito")).toContainText("Rubro creado.");

    await page.goto("/catalogo/rubros");
    await page
      .getByRole("row")
      .filter({ has: page.getByRole("link", { name: root.code, exact: true }) })
      .getByRole("link", { name: /Ver subrubros/ })
      .click();
    await expect(page.getByRole("cell", { name: child.name, exact: true })).toBeVisible();
    await page.getByRole("link", { name: "Todos los rubros" }).click();
    await expect(page).toHaveURL(/\/catalogo\/rubros$/);
    await expect(page.getByRole("cell", { name: root.name + " editado", exact: true })).toBeVisible();
    await expectNoA11yViolations(page);
  });

  test("errores por campo: vacío, foco en el primero y código duplicado", async ({ page }) => {
    await page.goto("/catalogo/rubros/nuevo");
    await page.getByRole("button", { name: "Crear rubro" }).click();
    const code = page.getByLabel("Código (obligatorio)");
    await expect(page.locator("#campo-code-error")).toHaveText("Código es obligatorio.");
    await expect(page.locator("#campo-name-error")).toHaveText("Nombre es obligatorio.");
    await expect(code).toBeFocused();
    await expect(code).toHaveAttribute("aria-invalid", "true");
    await expect(code).toHaveAttribute("aria-describedby", /campo-code-error/);
    await expectNoA11yViolations(page);

    await code.fill(root.code);
    await page.getByLabel("Nombre (obligatorio)").fill("Otro nombre distinto");
    await page.getByRole("button", { name: "Crear rubro" }).click();
    await expect(page.locator("#campo-code-error")).toContainText("Ya existe un registro con ese código");
    await expect(code).toBeFocused();
  });

  test("conflicto 412: otra persona modificó el rubro; se muestra y se puede recargar", async ({ page, context }) => {
    await page.goto("/catalogo/rubros");
    await page.getByRole("link", { name: root.code, exact: true }).click();
    await expect(page.getByLabel("Nombre (obligatorio)")).toHaveValue(`${root.name} editado`);

    const other = await context.newPage();
    await other.goto(page.url());
    await other.getByLabel("Nombre (obligatorio)").fill(`${root.name} por otra persona`);
    await other.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(other.getByTestId("aviso-exito")).toContainText("Cambios guardados.");
    await other.close();

    await page.getByLabel("Nombre (obligatorio)").fill(`${root.name} mi cambio`);
    await page.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(page.getByTestId("error-formulario")).toContainText("El recurso cambió mientras lo editaba");
    await expectNoA11yViolations(page);
    await page.getByRole("button", { name: "Cargar la versión vigente" }).click();
    await expect(page.getByLabel("Nombre (obligatorio)")).toHaveValue(`${root.name} por otra persona`);
    await expect(page.getByTestId("aviso-exito")).toContainText("versión vigente");
    // Con la versión vigente el guardado vuelve a funcionar.
    await page.getByLabel("Nombre (obligatorio)").fill(`${root.name} editado`);
    await page.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(page.getByTestId("aviso-exito")).toContainText("Cambios guardados.");
  });

  test("desactivar y reactivar con confirmación; el filtro de estado lo refleja", async ({ page }) => {
    await page.goto("/catalogo/rubros");
    await page.getByRole("link", { name: child.code, exact: true }).click();
    await page.getByRole("button", { name: "Desactivar" }).click();
    const dialog = page.getByRole("dialog", { name: /¿Desactivar este rubro\?/ });
    await expect(dialog).toBeVisible();
    await expectNoA11yViolations(page);
    await dialog.getByRole("button", { name: "Cancelar" }).click();
    await expect(page.getByTestId("estado-registro")).toHaveText("Activo");

    await page.getByRole("button", { name: "Desactivar" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Desactivar" }).click();
    await expect(page.getByTestId("estado-registro")).toHaveText("Inactivo");
    await expect(page.getByTestId("aviso-exito")).toContainText("Rubro desactivado.");

    await page.goto("/catalogo/rubros?status=inactive");
    await expect(page.getByRole("cell", { name: child.name, exact: true })).toBeVisible();
    await expect(page.getByRole("cell", { name: root.name + " editado", exact: true })).toHaveCount(0);

    await page.getByRole("link", { name: child.code, exact: true }).click();
    await page.getByRole("button", { name: "Reactivar" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Reactivar" }).click();
    await expect(page.getByTestId("estado-registro")).toHaveText("Activo");
  });
});

test.describe("marcas y modelos", () => {
  const brand = { code: `E2E-MA-${SUFFIX}`, name: `Marca E2E ${SUFFIX}` };
  const model = { code: `E2E-MO-${SUFFIX}`, name: `Modelo E2E ${SUFFIX}` };

  test("crear y editar una marca", async ({ page }) => {
    await page.goto("/catalogo/marcas/nuevo");
    await page.getByLabel("Código (obligatorio)").fill(brand.code);
    await page.getByLabel("Nombre (obligatorio)").fill(brand.name);
    await page.getByRole("button", { name: "Crear marca" }).click();
    await expect(page.getByTestId("aviso-exito")).toContainText("Marca creada.");
    await page.getByLabel("Descripción").fill("Marca sintética de prueba.");
    await page.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(page.getByTestId("aviso-exito")).toContainText("Cambios guardados.");
    await page.goto("/catalogo/marcas");
    await expect(page.getByRole("cell", { name: brand.name, exact: true })).toBeVisible();
  });

  test("crear un modelo con su marca; la marca no se puede cambiar; filtro por marca", async ({ page }) => {
    await page.goto("/catalogo/modelos/nuevo");
    await page.getByRole("button", { name: "Crear modelo" }).click();
    await expect(page.locator("#campo-brand_id-error")).toHaveText("Seleccione marca.");
    await page.getByLabel("Código (obligatorio)").fill(model.code);
    await page.getByLabel("Nombre (obligatorio)").fill(model.name);
    await page.getByLabel("Marca (obligatorio)").selectOption({ label: `${brand.code} · ${brand.name}` });
    await page.getByRole("button", { name: "Crear modelo" }).click();
    await expect(page.getByTestId("aviso-exito")).toContainText("Modelo creado.");
    await expect(page.getByTestId("valor-brand_id")).toHaveText(`${brand.code} · ${brand.name}`);
    await expect(page.getByLabel("Marca")).toHaveCount(0); // de solo lectura: no hay selector
    await page.getByLabel("Nombre (obligatorio)").fill(`${model.name} v2`);
    await page.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(page.getByTestId("aviso-exito")).toContainText("Cambios guardados.");

    await page.goto("/catalogo/modelos");
    await page.getByLabel("Marca").selectOption({ label: `${brand.code} · ${brand.name}` });
    await expect(page).toHaveURL(/brand_id=/);
    await expect(page.getByRole("cell", { name: `${model.name} v2` })).toBeVisible();
    await expect(page.getByRole("cell", { name: `${brand.code} · ${brand.name}` })).toBeVisible();
    await expectNoA11yViolations(page);
  });

  test("categorías y unidades: alta con símbolo y símbolo duplicado como error de campo", async ({ page }) => {
    await page.goto("/catalogo/unidades/nuevo");
    await page.getByLabel("Código (obligatorio)").fill(`E2E-U-${SUFFIX}`);
    await page.getByLabel("Nombre (obligatorio)").fill(`Unidad E2E ${SUFFIX}`);
    await page.getByLabel("Símbolo (obligatorio)").fill(`u${SUFFIX.toLowerCase()}`);
    await page.getByRole("button", { name: "Crear unidad de medida" }).click();
    await expect(page.getByTestId("aviso-exito")).toContainText("Unidad de medida creada.");

    await page.goto("/catalogo/unidades/nuevo");
    await page.getByLabel("Código (obligatorio)").fill(`E2E-V-${SUFFIX}`);
    await page.getByLabel("Nombre (obligatorio)").fill(`Otra unidad E2E ${SUFFIX}`);
    await page.getByLabel("Símbolo (obligatorio)").fill(`u${SUFFIX.toLowerCase()}`);
    await page.getByRole("button", { name: "Crear unidad de medida" }).click();
    await expect(page.locator("#campo-symbol-error")).toContainText("Ya existe una unidad con ese símbolo");
    await expect(page.getByLabel("Símbolo (obligatorio)")).toBeFocused();

    await page.goto("/catalogo/categorias/nuevo");
    await expectNoA11yViolations(page);
  });
});
