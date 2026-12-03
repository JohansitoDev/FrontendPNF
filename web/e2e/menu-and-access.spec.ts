import { expect, test } from "@playwright/test";

import { ADMIN, login, PLAIN_USER, watchCsp } from "./helpers";

test.describe("menú según el rol y acceso denegado", () => {
  test("un usuario con permisos de organización y bandeja ve esas secciones", async ({ page }) => {
    const csp = watchCsp(page);
    await login(page, ADMIN.email);
    const nav = page.getByRole("navigation", { name: "Navegación principal" });
    await expect(nav.getByRole("heading", { name: "Organización" })).toBeVisible();
    for (const name of ["Sedes", "Departamentos", "Ubicaciones", "Empleados", "Bandeja de aprobación", "Mi perfil"]) {
      await expect(nav.getByRole("link", { name })).toBeVisible();
    }
    // El perfil lista los permisos en español.
    await expect(page.getByText("Consultar sedes")).toBeVisible();
    expect(csp).toEqual([]);
  });

  test("un usuario sin roles no ve Organización ni Bandeja", async ({ page }) => {
    await login(page, PLAIN_USER.email);
    const nav = page.getByRole("navigation", { name: "Navegación principal" });
    await expect(nav.getByRole("link", { name: "Mi perfil" })).toBeVisible();
    await expect(nav.getByRole("heading", { name: "Organización" })).toHaveCount(0);
    await expect(nav.getByRole("link", { name: "Sedes" })).toHaveCount(0);
    await expect(nav.getByRole("link", { name: "Bandeja de aprobación" })).toHaveCount(0);
    await expect(page.getByTestId("sin-permisos")).toBeVisible();
  });

  test("navegar directo a una vista sin permiso muestra «Acceso denegado» (decide la API)", async ({ page }) => {
    await login(page, PLAIN_USER.email);
    for (const path of ["/organizacion/sedes", "/organizacion/empleados", "/bandeja"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { name: "Acceso denegado" })).toBeVisible();
      await expect(page.locator("main [role=alert]")).toContainText("No tiene permiso");
    }
  });

  test("un recurso de organización inexistente es 404 de la aplicación", async ({ page }) => {
    await login(page, ADMIN.email);
    const response = await page.goto("/organizacion/inexistente");
    expect(response?.status()).toBe(404);
    // También con esqueleto de carga: un identificador de tarea inválido es 404 real, no 200.
    expect((await page.goto("/bandeja/no-es-uuid"))?.status()).toBe(404);
  });
});

test.describe("organización (solo lectura)", () => {
  test("lista las sedes y filtra con la búsqueda q", async ({ page }) => {
    await login(page, ADMIN.email, "/organizacion/sedes");
    await expect(page.getByRole("heading", { name: "Sedes", level: 1 })).toBeVisible();
    const table = page.getByRole("table", { name: "Sedes" });
    await expect(table.getByRole("cell", { name: "Sede Norte" })).toBeVisible();
    await expect(table.getByRole("cell", { name: "Sede Sur" })).toBeVisible();

    await page.getByRole("searchbox", { name: "Buscar" }).fill("Sur");
    await page.getByRole("button", { name: "Buscar", exact: true }).click();
    await expect(page).toHaveURL(/q=Sur/);
    await expect(table.getByRole("cell", { name: "Sede Sur" })).toBeVisible();
    await expect(table.getByRole("cell", { name: "Sede Norte" })).toHaveCount(0);
  });

  test("la búsqueda filtra mientras se escribe (300 ms), se refleja en la URL y sobrevive a la recarga", async ({ page }) => {
    await login(page, ADMIN.email, "/organizacion/sedes");
    const table = page.getByRole("table", { name: "Sedes" });
    await expect(page.getByTestId("contador-resultados")).toContainText("2 registros en esta página");
    // Sin pulsar «Buscar»: solo teclear.
    await page.getByRole("searchbox", { name: "Buscar" }).pressSequentially("Sur");
    await expect(page).toHaveURL(/q=Sur/);
    await expect(table.getByRole("cell", { name: "Sede Norte" })).toHaveCount(0);
    await expect(table.getByRole("cell", { name: "Sede Sur" })).toBeVisible();
    await expect(page.getByTestId("contador-resultados")).toContainText("1 registro en esta página");
    await page.reload();
    await expect(page.getByRole("searchbox", { name: "Buscar" })).toHaveValue("Sur");
    await expect(table.getByRole("cell", { name: "Sede Norte" })).toHaveCount(0);

    // Sin coincidencias: estado vacío con sugerencia.
    await page.getByRole("searchbox", { name: "Buscar" }).fill("zzz");
    await expect(page).toHaveURL(/q=zzz/);
    await expect(page.getByTestId("sin-resultados")).toContainText("No hay registros que coincidan con «zzz».");
    await expect(page.getByTestId("sin-resultados")).toContainText("limpie la búsqueda");
    await page.getByRole("link", { name: "limpie la búsqueda" }).click();
    await expect(page).toHaveURL(/\/organizacion\/sedes$/);
    await expect(table.getByRole("cell", { name: "Sede Norte" })).toBeVisible();
  });

  test("lista departamentos, ubicaciones y empleados", async ({ page }) => {
    await login(page, ADMIN.email, "/organizacion/departamentos");
    await expect(page.getByRole("cell", { name: "Departamento Administrativo" })).toBeVisible();
    await page.goto("/organizacion/ubicaciones");
    await expect(page.getByRole("cell", { name: "Almacén Central" })).toBeVisible();
    await page.goto("/organizacion/empleados");
    await expect(page.getByRole("cell", { name: "Ana Ejemplo" })).toBeVisible();
    await expect(page.getByRole("cell", { name: "ana.ejemplo@example.test" })).toBeVisible();
  });
});
