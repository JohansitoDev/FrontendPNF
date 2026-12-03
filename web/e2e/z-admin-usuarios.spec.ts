/**
 * Usuarios (U13): asignar un rol con alcance de sede a `usuario.dev` y revocarlo con motivo, vincular
 * y desvincular un empleado, y la segregación de funciones (nadie se asigna roles a sí mismo). Corre
 * al final (prefijo `z-`) y antes de `zz-solo-lectura`: deja a `usuario.dev` sin roles vigentes.
 * REQUIERE un entorno limpio (`run-local.sh` crea uno nuevo en cada ejecución): parte de que `usuario.dev`
 * no tiene institución ni roles y de la semilla (EMP-1, sedes NORTE y SUR). No se puede repetir sobre el
 * mismo realm sin reiniciarlo.
 */
import { expect } from "@playwright/test";

import { ADMIN, ADMIN_STATE, expectNoA11yViolations, PLAIN_USER, setTheme, test } from "./helpers";

test.use({ storageState: ADMIN_STATE, expectedStatuses: [403, 412] }); // la escritura sobre uno mismo se rechaza a propósito
test.describe.configure({ mode: "serial" });

const ROLE_LABEL = "E2E-LECTOR · Lector E2E (sintético)";
const BRANCH_LABEL = "NORTE · Sede Norte";

test("el listado filtra por estado y por usuarios pendientes de asignar", async ({ page }) => {
  await page.goto("/administracion/usuarios");
  await expect(page.getByRole("heading", { level: 1, name: "Usuarios" })).toBeVisible();
  await expect(page.getByRole("link", { name: ADMIN.name })).toBeVisible();
  await expect(page.getByRole("link", { name: PLAIN_USER.name })).toBeVisible();

  await page.getByLabel("Institución").selectOption("true");
  await expect(page).toHaveURL(/unassigned=true/);
  await expect(page.getByRole("link", { name: PLAIN_USER.name })).toBeVisible();
  await expect(page.getByRole("link", { name: ADMIN.name })).toHaveCount(0);
  await expectNoA11yViolations(page);

  await page.getByLabel("Institución").selectOption("");
  await expect(page).not.toHaveURL(/unassigned/);
  await expect(page.getByRole("link", { name: ADMIN.name })).toBeVisible();
  await page.getByRole("searchbox", { name: "Buscar" }).fill("Admin Desarrollo");
  await expect(page).toHaveURL(/q=Admin/);
  await expect(page.getByRole("link", { name: PLAIN_USER.name })).toHaveCount(0);
});

test("asignar un rol con alcance de sede, vincular un empleado y revocar con motivo", async ({ page, context, baseURL }) => {
  await page.goto("/administracion/usuarios");
  await page.getByRole("link", { name: PLAIN_USER.name }).click();
  await expect(page.getByRole("heading", { level: 1, name: PLAIN_USER.name })).toBeVisible();
  await expect(page.getByTestId("sin-roles")).toBeVisible();
  // Sin institución todavía: no se puede vincular un empleado.
  await expect(page.getByText("Asigne primero un rol")).toBeVisible();

  // Validación: sede obligatoria.
  await page.getByLabel("Rol (obligatorio)").selectOption({ label: ROLE_LABEL });
  await page.getByLabel("Alcance").selectOption("branch");
  await page.getByRole("button", { name: "Asignar rol" }).click();
  await expect(page.getByText("Seleccione una sede.")).toBeVisible();
  await expect(page.getByLabel("Sede (obligatorio)")).toBeFocused();
  await expectNoA11yViolations(page);

  await page.getByLabel("Sede (obligatorio)").selectOption({ label: BRANCH_LABEL });
  await page.getByRole("button", { name: "Asignar rol" }).click();
  await expect(page.getByTestId("aviso-exito").first()).toContainText("Rol asignado.");
  const row = page.getByTestId("asignacion-E2E-LECTOR");
  await expect(row).toContainText("Sede: NORTE · Sede Norte");
  await expect(row).toContainText("Vigente");

  // Vínculo con empleado (ya tiene institución).
  await page.reload();
  await page.getByLabel("Buscar empleado activo").fill("Ana");
  await expect(page.getByLabel("Empleado", { exact: true }).locator("option", { hasText: "EMP-1 · Ana Ejemplo" })).toHaveCount(1);
  await page.getByRole("button", { name: "Vincular empleado" }).click();
  await expect(page.locator("#empleado-vinculo-error")).toHaveText("Seleccione un empleado.");
  await page.getByLabel("Empleado", { exact: true }).selectOption({ label: "EMP-1 · Ana Ejemplo" });
  await page.getByRole("button", { name: "Vincular empleado" }).click();
  await expect(page.getByTestId("empleado-actual")).toContainText("EMP-1");
  await page.reload();
  await expect(page.getByTestId("empleado-actual")).toContainText("Ana Ejemplo");
  await page.getByRole("button", { name: "Desvincular empleado" }).click();
  await expect(page.getByRole("dialog", { name: "¿Desvincular al empleado?" })).toBeVisible();
  await page.getByRole("button", { name: "Desvincular", exact: true }).click();
  await expect(page.getByTestId("sin-empleado")).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("sin-empleado")).toBeVisible();

  // Revocar: el motivo es obligatorio.
  await page.getByRole("button", { name: "Revocar el rol E2E-LECTOR" }).click();
  const dialog = page.getByRole("dialog", { name: /Revocar el rol E2E-LECTOR/ });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Revocar rol" }).click();
  await expect(dialog.getByText("El motivo es obligatorio.")).toBeVisible();
  await setTheme(context, baseURL!, "dark");
  await page.reload();
  await page.getByRole("button", { name: "Revocar el rol E2E-LECTOR" }).click();
  await expectNoA11yViolations(page);
  await dialog.getByLabel("Motivo (obligatorio)").fill("Prueba E2E de revocación (dato sintético).");
  await dialog.getByRole("button", { name: "Revocar rol" }).click();
  await expect(row).toContainText("Revocada");
  await expect(row).toContainText("Prueba E2E de revocación");
  await expect(page.getByRole("button", { name: "Revocar el rol E2E-LECTOR" })).toHaveCount(0);
});

test("un 412 al vincular recarga el empleado vigente y no el antiguo", async ({ page }) => {
  await page.goto("/administracion/usuarios");
  await page.getByRole("link", { name: PLAIN_USER.name }).click();
  await expect(page.getByTestId("sin-empleado")).toBeVisible();
  await page.getByLabel("Buscar empleado activo").fill("Ana");
  await expect(page.getByLabel("Empleado", { exact: true }).locator("option", { hasText: "EMP-1 · Ana Ejemplo" })).toHaveCount(1);
  await page.getByLabel("Empleado", { exact: true }).selectOption({ label: "EMP-1 · Ana Ejemplo" });

  // Otra sesión vincula al mismo usuario mientras esta pantalla sigue abierta (el ETag queda viejo).
  const userId = page.url().split("/").pop()!;
  const linked = await page.evaluate(async (id) => {
    const headers = { "X-SIGAP-CSRF": "1" };
    const user = await fetch(`/bff/api/users/${id}`, { headers });
    const employees = (await (await fetch("/bff/api/employees?q=EMP-1", { headers })).json()) as { items: Array<{ id: string }> };
    const response = await fetch(`/bff/api/users/${id}/employee-link`, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json", "If-Match": user.headers.get("etag")! },
      body: JSON.stringify({ employee_id: employees.items[0]!.id }),
    });
    return response.status;
  }, userId);
  expect(linked).toBe(200);

  await page.getByRole("button", { name: "Vincular empleado" }).click();
  await expect(page.getByTestId("error-formulario")).toBeVisible();
  await page.getByRole("button", { name: "Cargar la versión vigente" }).click();
  await expect(page.getByTestId("empleado-actual")).toContainText("Ana Ejemplo");
  await expect(page.getByTestId("error-formulario")).toHaveCount(0);

  // El diálogo nombra al empleado vigente y desvincular funciona con el ETag nuevo.
  await page.getByRole("button", { name: "Desvincular empleado" }).click();
  await expect(page.getByRole("dialog", { name: "¿Desvincular al empleado?" })).toContainText("Ana Ejemplo");
  await page.getByRole("button", { name: "Desvincular", exact: true }).click();
  await expect(page.getByTestId("sin-empleado")).toBeVisible();
});

test("nadie puede asignarse ni revocarse roles a sí mismo: los controles se ocultan y la API responde 403", async ({ page }) => {
  await page.goto("/administracion/usuarios");
  await page.getByRole("link", { name: ADMIN.name }).click();
  await expect(page.getByRole("heading", { level: 1, name: ADMIN.name })).toBeVisible();
  await expect(page.getByTestId("aviso-propio-usuario")).toContainText("No puede asignarse ni revocarse roles a sí mismo");
  await expect(page.getByTestId("form-asignar")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Revocar el rol/ })).toHaveCount(0);
  await expect(page.getByTestId("asignacion-E2E-ADMIN")).toBeVisible();
  await expectNoA11yViolations(page);

  const userId = page.url().split("/").pop()!;
  const status = await page.evaluate(async (id) => {
    const roles = await (await fetch("/bff/api/roles?limit=100", { headers: { "X-SIGAP-CSRF": "1" } })).json();
    const roleId = (roles.items as Array<{ id: string; code: string }>).find((r) => r.code === "E2E-LECTOR")!.id;
    const response = await fetch(`/bff/api/users/${id}/roles`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-SIGAP-CSRF": "1" },
      body: JSON.stringify({ role_id: roleId, scope_type: "institution" }),
    });
    return response.status;
  }, userId);
  expect(status).toBe(403);
});
