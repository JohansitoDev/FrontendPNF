/**
 * Administración de Organización (U12): crear y editar sedes, departamentos (con padre), ubicaciones
 * (con sede y padre) y empleados. Corre al final (prefijo `z-`): crea registros que los specs
 * anteriores no esperan en la semilla.
 */
import { expect } from "@playwright/test";

import { ADMIN_STATE, expectNoA11yViolations, test } from "./helpers";

test.use({ storageState: ADMIN_STATE, expectedStatuses: [409] }); // el ciclo se provoca a propósito
test.describe.configure({ mode: "serial" });

const SUFFIX = Date.now().toString(36).toUpperCase().slice(-5);
const branch = { code: `E2E-SE-${SUFFIX}`, name: `Sede E2E ${SUFFIX}` };
const parentDept = { code: `E2E-DP-${SUFFIX}`, name: `Departamento E2E ${SUFFIX}` };
const childDept = { code: `E2E-DH-${SUFFIX}`, name: `Departamento hijo E2E ${SUFFIX}` };

test("crear y editar una sede", async ({ page }) => {
  await page.goto("/organizacion/sedes");
  await page.getByTestId("boton-nuevo").click();
  await expect(page.getByRole("heading", { level: 1, name: "Nueva sede" })).toBeVisible();
  await expectNoA11yViolations(page);
  await page.getByLabel("Código (obligatorio)").fill(branch.code);
  await page.getByLabel("Nombre (obligatorio)").fill(branch.name);
  await page.getByRole("button", { name: "Crear sede" }).click();
  await expect(page.getByTestId("aviso-exito")).toContainText("Sede creada.");
  await expect(page.getByTestId("valor-code")).toHaveText(branch.code);

  await page.getByLabel("Nombre (obligatorio)").fill(`${branch.name} editada`);
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page.getByTestId("aviso-exito")).toContainText("Cambios guardados.");
  await expect(page.getByRole("heading", { level: 1, name: `${branch.name} editada` })).toBeVisible();
  await page.goto("/organizacion/sedes");
  await expect(page.getByRole("cell", { name: `${branch.name} editada` })).toBeVisible();
});

test("crear un departamento raíz y un hijo con selector de padre, y editarlos", async ({ page }) => {
  await page.goto("/organizacion/departamentos/nuevo");
  await page.getByLabel("Código (obligatorio)").fill(parentDept.code);
  await page.getByLabel("Nombre (obligatorio)").fill(parentDept.name);
  await page.getByRole("button", { name: "Crear departamento" }).click();
  await expect(page.getByTestId("aviso-exito")).toContainText("Departamento creado.");

  await page.goto("/organizacion/departamentos/nuevo");
  await page.getByLabel("Código (obligatorio)").fill(childDept.code);
  await page.getByLabel("Nombre (obligatorio)").fill(childDept.name);
  await page.getByLabel("Departamento padre").selectOption({ label: `${parentDept.code} · ${parentDept.name}` });
  await page.getByRole("button", { name: "Crear departamento" }).click();
  await expect(page.getByTestId("aviso-exito")).toContainText("Departamento creado.");
  await expect(page.getByLabel("Departamento padre")).toHaveValue(/[0-9a-f-]{36}/);

  // Editar: renombrar y volver raíz (padre vacío → null).
  await page.getByLabel("Nombre (obligatorio)").fill(`${childDept.name} editado`);
  await page.getByLabel("Departamento padre").selectOption("");
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page.getByTestId("aviso-exito")).toContainText("Cambios guardados.");
  await expect(page.getByLabel("Departamento padre")).toHaveValue("");
  await expectNoA11yViolations(page);

  // El propio registro no se ofrece como padre.
  await expect(page.getByLabel("Departamento padre").locator("option", { hasText: childDept.code })).toHaveCount(0);
});

test("un ciclo en la jerarquía se rechaza con un mensaje en el campo padre", async ({ page }) => {
  await page.goto("/organizacion/departamentos");
  await page.getByRole("link", { name: childDept.code, exact: true }).click();
  await page.getByLabel("Departamento padre").selectOption({ label: `${parentDept.code} · ${parentDept.name}` });
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page.getByTestId("aviso-exito")).toContainText("Cambios guardados.");

  await page.goto("/organizacion/departamentos");
  await page.getByRole("link", { name: parentDept.code, exact: true }).click();
  await page.getByLabel("Departamento padre").selectOption({ label: `${childDept.code} · ${childDept.name} editado` });
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page.locator("#campo-parent_id-error")).toContainText("ciclo");
  await expect(page.getByTestId("error-formulario")).toBeVisible();
  await expect(page.getByLabel("Departamento padre")).toBeFocused();
});

test("ubicaciones: la sede es inmutable y el padre se limita a la misma sede", async ({ page }) => {
  const root = { code: `E2E-UB-${SUFFIX}`, name: `Ubicación E2E ${SUFFIX}` };
  const leaf = { code: `E2E-UH-${SUFFIX}`, name: `Ubicación hija E2E ${SUFFIX}` };
  await page.goto("/organizacion/ubicaciones/nuevo");
  await page.getByRole("button", { name: "Crear ubicación" }).click();
  await expect(page.locator("#campo-branch_id-error")).toHaveText("Seleccione sede.");
  await page.getByLabel("Código (obligatorio)").fill(root.code);
  await page.getByLabel("Nombre (obligatorio)").fill(root.name);
  await page.getByLabel("Sede (obligatorio)").selectOption({ label: `${branch.code} · ${branch.name} editada` });
  await page.getByLabel("Tipo").fill("edificio");
  await page.getByRole("button", { name: "Crear ubicación" }).click();
  await expect(page.getByTestId("aviso-exito")).toContainText("Ubicación creada.");
  await expect(page.getByTestId("valor-branch_id")).toContainText(branch.code);

  await page.goto("/organizacion/ubicaciones/nuevo");
  await page.getByLabel("Código (obligatorio)").fill(leaf.code);
  await page.getByLabel("Nombre (obligatorio)").fill(leaf.name);
  // Sin sede elegida no hay padres que ofrecer; con la sede aparecen solo las de esa sede.
  await expect(page.getByLabel("Ubicación padre").locator("option")).toHaveCount(1);
  await page.getByLabel("Sede (obligatorio)").selectOption({ label: `${branch.code} · ${branch.name} editada` });
  await page.getByLabel("Ubicación padre").selectOption({ label: `${root.code} · ${root.name}` });
  await page.getByRole("button", { name: "Crear ubicación" }).click();
  await expect(page.getByTestId("aviso-exito")).toContainText("Ubicación creada.");

  await page.getByLabel("Tipo").fill("piso");
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page.getByTestId("aviso-exito")).toContainText("Cambios guardados.");
  await expect(page.getByLabel("Sede")).toHaveCount(0);
  await expectNoA11yViolations(page);
});

test("crear y editar un empleado (correo opcional) con validación de campo", async ({ page }) => {
  const employee = { code: `E2E-EM-${SUFFIX}` };
  await page.goto("/organizacion/empleados/nuevo");
  await page.getByLabel("Código (obligatorio)").fill(employee.code);
  await page.getByLabel("Nombres (obligatorio)").fill("Berta");
  await page.getByLabel("Apellidos (obligatorio)").fill("Sintética");
  await page.getByLabel("Correo institucional").fill("correo-invalido");
  await page.getByRole("button", { name: "Crear empleado" }).click();
  await expect(page.locator("#campo-email-error")).toHaveText("Correo electrónico no válido.");
  await expect(page.getByLabel("Correo institucional")).toBeFocused();
  await page.getByLabel("Correo institucional").fill("berta.sintetica@example.test");
  await page.getByRole("button", { name: "Crear empleado" }).click();
  await expect(page.getByTestId("aviso-exito")).toContainText("Empleado creado.");
  await expect(page.getByRole("heading", { level: 1, name: "Berta Sintética" })).toBeVisible();

  await page.getByLabel("Apellidos (obligatorio)").fill("Sintética Prueba");
  await page.getByLabel("Correo institucional").fill("");
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page.getByTestId("aviso-exito")).toContainText("Cambios guardados.");
  await expect(page.getByRole("heading", { level: 1, name: "Berta Sintética Prueba" })).toBeVisible();
  await expectNoA11yViolations(page);
});
