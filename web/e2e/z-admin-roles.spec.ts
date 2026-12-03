/**
 * Roles (U13): crear un rol con permisos agrupados por módulo y consultarlo. Corre al final (prefijo
 * `z-`): crea un rol que los specs anteriores no esperan. Los códigos llevan un sufijo único y las
 * aserciones sobre `E2E-LECTOR` solo dependen de su definición en `run-local.sh`; aun así se ejecuta sobre el
 * realm limpio que crea `run-local.sh` en cada corrida.
 */
import { expect } from "@playwright/test";

import { ADMIN_STATE, expectNoA11yViolations, setTheme, test } from "./helpers";

test.use({ storageState: ADMIN_STATE, expectedStatuses: [409] }); // el código duplicado se provoca a propósito
test.describe.configure({ mode: "serial" });

const SUFFIX = Date.now().toString(36).toUpperCase().slice(-5);
const role = { code: `E2E-RL-${SUFFIX}`, name: `Rol E2E ${SUFFIX}` };

test("el listado de roles muestra los permisos agrupados por módulo", async ({ page }) => {
  await page.goto("/administracion/roles");
  await expect(page.getByRole("heading", { level: 1, name: "Roles" })).toBeVisible();
  const row = page.getByTestId("rol-E2E-LECTOR");
  await expect(row).toBeVisible();
  await row.getByText(/permisos/).first().click();
  await expect(row.getByRole("heading", { name: "Catálogo" })).toBeVisible();
  await expect(row.getByText("Consultar rubros")).toBeVisible();
  await expect(row.getByText("Crear rubros")).toHaveCount(0); // el lector solo consulta
  await expectNoA11yViolations(page);
});

test("crear un rol exige al menos un permiso y se crea con permisos seleccionados por módulo", async ({ page, context, baseURL }) => {
  await page.goto("/administracion/roles");
  await page.getByTestId("boton-nuevo").click();
  await expect(page.getByRole("heading", { level: 1, name: "Nuevo rol" })).toBeVisible();
  await expectNoA11yViolations(page);

  await page.getByLabel("Código (obligatorio)").fill(role.code.toLowerCase());
  await expect(page.getByLabel("Código (obligatorio)")).toHaveValue(role.code);
  await page.getByLabel("Nombre (obligatorio)").fill(role.name);
  await page.getByRole("button", { name: "Crear rol" }).click();
  await expect(page.getByText("Seleccione al menos un permiso.")).toBeVisible();
  await expect(page.getByTestId("contador-permisos")).toContainText("Seleccionados: 0");

  await page.getByLabel("Seleccionar todo en Auditoría").check();
  await page.getByLabel(/Consultar sedes/).check();
  await expect(page.getByTestId("contador-permisos")).toContainText("Seleccionados: 2");
  await page.getByLabel("Seleccionar todo en Auditoría").uncheck();
  await expect(page.getByTestId("contador-permisos")).toContainText("Seleccionados: 1");
  await page.getByLabel("Seleccionar todo en Auditoría").check();

  await setTheme(context, baseURL!, "dark");
  await page.reload();
  await expectNoA11yViolations(page);
  await page.getByLabel("Código (obligatorio)").fill(role.code);
  await page.getByLabel("Nombre (obligatorio)").fill(role.name);
  await page.getByLabel("Seleccionar todo en Auditoría").check();
  await page.getByLabel(/Consultar sedes/).check();
  await page.getByRole("button", { name: "Crear rol" }).click();

  await expect(page.getByTestId("aviso-exito")).toContainText("Rol creado.");
  const row = page.getByTestId(`rol-${role.code}`);
  await expect(row).toBeVisible();
  await row.getByText(/2 permisos/).click();
  await expect(row.getByText("Consultar eventos de auditoría")).toBeVisible();
  await expect(row.getByText("Consultar sedes")).toBeVisible();
});

test("un código duplicado se señala en el campo", async ({ page }) => {
  await page.goto("/administracion/roles/nuevo");
  await page.getByLabel("Código (obligatorio)").fill(role.code);
  await page.getByLabel("Nombre (obligatorio)").fill("Duplicado");
  await page.getByLabel(/Consultar sedes/).check();
  await page.getByRole("button", { name: "Crear rol" }).click();
  await expect(page.locator("#rol-codigo-error")).toHaveText("Ya existe un rol con ese código.");
  await expect(page.getByLabel("Código (obligatorio)")).toBeFocused();
});
