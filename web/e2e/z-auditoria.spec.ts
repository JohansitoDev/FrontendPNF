/**
 * Auditoría (U13): consulta con filtros en la URL, detalle expandible con cambios y rango de fechas.
 * Corre al final (prefijo `z-`): se apoya en los eventos que dejaron los specs anteriores.
 */
import { expect } from "@playwright/test";

import { ADMIN_STATE, expectNoA11yViolations, setTheme, test } from "./helpers";

test.use({ storageState: ADMIN_STATE });

function todaySantoDomingo(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santo_Domingo" }).format(new Date());
}

for (const theme of ["light", "dark"] as const) {
  test(`la pantalla no tiene violaciones (${theme === "light" ? "claro" : "oscuro"})`, async ({ page, context, baseURL }) => {
    await setTheme(context, baseURL!, theme);
    await page.goto("/auditoria");
    await expect(page.getByRole("heading", { level: 1, name: "Auditoría" })).toBeVisible();
    await expect(page.getByTestId("evento-auditoria").first()).toBeVisible();
    await expectNoA11yViolations(page);
  });
}

test("filtrar por tipo de recurso y acción refleja la URL y muestra el detalle con los cambios", async ({ page }) => {
  await page.goto("/auditoria");
  await page.getByLabel("Tipo de recurso").fill("role");
  await page.getByLabel("Acción").fill("identity.role.create");
  await page.getByRole("button", { name: "Consultar" }).click();
  await expect(page).toHaveURL(/resource_type=role/);
  await expect(page).toHaveURL(/action=identity\.role\.create/);
  const events = page.getByTestId("evento-auditoria");
  await expect(events.first()).toBeVisible();
  await expect(events.first()).toContainText("identity.role.create");
  await expect(events.first()).toContainText("Correcto");

  await events.first().getByText("Ver detalle").click();
  await expect(events.first().getByTestId("cambios-evento")).toBeVisible();
  await expect(events.first().getByText("Correlación")).toBeVisible();
  await expectNoA11yViolations(page);

  // El filtro sobrevive a la recarga y «Limpiar filtros» lo quita.
  await page.reload();
  await expect(page.getByLabel("Tipo de recurso")).toHaveValue("role");
  await page.getByRole("link", { name: "Limpiar filtros" }).click();
  await expect(page).toHaveURL(/\/auditoria$/);
});

test("avisa de filtros no válidos y de un rango de fechas invertido", async ({ page }) => {
  await page.goto("/auditoria?actor_id=no-uuid&outcome=otro&desde=2026-12-05&hasta=2026-12-01");
  const avisos = page.getByTestId("avisos-filtros");
  await expect(avisos).toContainText("No se aplicaron estos filtros por no ser válidos: Id del actor, Resultado");
  await expect(avisos).toContainText("«Desde» es posterior a «Hasta»");
  await expect(page.getByTestId("evento-auditoria").first()).toBeVisible(); // el rango invertido no se envía
  await expect(page.getByLabel("Desde")).toHaveAttribute("max", "2026-12-01");
  await expect(page.getByLabel("Id del actor")).toHaveAttribute("maxlength", "36");
  await expect(page.getByLabel("Correlación")).toHaveAttribute("maxlength", "128");
  await expectNoA11yViolations(page);
});

test("el rango de fechas usa la hora de Santo Domingo y un filtro sin coincidencias muestra el estado vacío", async ({ page }) => {
  const today = todaySantoDomingo();
  await page.goto(`/auditoria?desde=${today}&hasta=${today}`);
  await expect(page.getByTestId("evento-auditoria").first()).toBeVisible();
  await page.goto("/auditoria?desde=2099-01-01");
  await expect(page.getByTestId("sin-resultados")).toContainText("No hay eventos con esos filtros.");
  await page.goto("/auditoria?resource_type=user_role&outcome=denied&correlation_id=no-existe");
  await expect(page.getByTestId("sin-resultados")).toBeVisible();
});
