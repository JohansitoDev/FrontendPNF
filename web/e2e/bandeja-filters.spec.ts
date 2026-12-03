import { expect } from "@playwright/test";

import { ADMIN_STATE, test } from "./helpers";

test.use({ storageState: ADMIN_STATE });

test.describe("filtros de la Bandeja (URL como fuente de verdad)", () => {
  test("filtrar y limpiar cambia la URL y la lista", async ({ page }) => {
    await page.goto("/bandeja");
    const table = page.getByRole("table", { name: "Tareas abiertas" });
    await expect(table).toBeVisible();
    const all = (await table.getByRole("row").count()) - 1;
    expect(all).toBeGreaterThan(0);
    await expect(page.getByTestId("contador-resultados")).toContainText(`${all} tarea`);
    await expect(page.getByRole("button", { name: "Limpiar" })).toBeDisabled();

    // Un filtro que no coincide vacía la lista, con estado vacío y sugerencia.
    await page.getByLabel("Definición (código)").fill("NO-EXISTE");
    await page.getByRole("button", { name: "Filtrar" }).click();
    await expect(page).toHaveURL(/definition_code=NO-EXISTE/);
    await expect(page.getByTestId("bandeja-vacia")).toContainText("Ninguna tarea coincide con los filtros.");
    await expect(page.getByRole("table", { name: "Tareas abiertas" })).toHaveCount(0);

    // Limpiar vuelve a /bandeja sin parámetros.
    await page.getByRole("button", { name: "Limpiar" }).click();
    await expect(page).toHaveURL(/\/bandeja$/);
    await expect(table.getByRole("row")).toHaveCount(all + 1);

    // Un filtro que sí coincide conserva las tareas; recargar mantiene los valores en los campos.
    await page.getByLabel("Definición (código)").fill("E2E-COMPRA");
    await page.getByLabel("Tipo de trámite").fill("requisicion");
    await page.getByRole("button", { name: "Filtrar" }).click();
    await expect(page).toHaveURL(/definition_code=E2E-COMPRA/);
    await expect(page).toHaveURL(/subject_type=requisicion/);
    await expect(table.getByRole("row")).toHaveCount(all + 1);
    await page.reload();
    await expect(page.getByLabel("Definición (código)")).toHaveValue("E2E-COMPRA");
    await expect(page.getByLabel("Tipo de trámite")).toHaveValue("requisicion");
  });

  test("abrir la URL con filtros ya filtra (compartible) y la antigüedad se muestra sin hablar de «vencida»", async ({ page }) => {
    await page.goto("/bandeja?subject_type=no-existe");
    await expect(page.getByTestId("bandeja-vacia")).toBeVisible();
    await page.goto("/bandeja");
    await expect(page.getByRole("table", { name: "Tareas abiertas" }).getByRole("cell", { name: /hoy/ }).first()).toBeVisible();
    await expect(page.getByText(/vencid/i)).toHaveCount(0);
  });
});
