import { expect, test } from "@playwright/test";

import { ADMIN, login, watchCsp } from "./helpers";

test.describe.configure({ mode: "serial" });

test.describe("bandeja de aprobación", () => {
  test("lista las tareas abiertas y muestra el detalle con historial", async ({ page }) => {
    await login(page, ADMIN.email, "/bandeja");
    const table = page.getByRole("table", { name: "Tareas abiertas" });
    await expect(table.getByRole("row")).toHaveCount(3); // cabecera + 2 tareas
    await expect(table.getByRole("cell", { name: "Revisión" }).first()).toBeVisible();

    await table.getByRole("link", { name: /Abrir tarea Revisión/ }).first().click();
    await expect(page.getByRole("heading", { level: 1, name: /Revisión · E2E-COMPRA/ })).toBeVisible();
    await expect(page.getByTestId("historial")).toContainText("Trámite iniciado");
    await expect(page.getByRole("heading", { name: "Decidir tarea" })).toBeVisible();
  });

  test("el motivo es obligatorio y el error se anuncia", async ({ page }) => {
    await login(page, ADMIN.email, "/bandeja");
    await page.getByRole("link", { name: /Abrir tarea Revisión/ }).first().click();
    await page.getByLabel("Aprobar").check();
    await page.getByRole("button", { name: "Registrar decisión" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "No se pudo registrar la decisión" })).toBeVisible();
    await expect(page.locator("#motivo-error")).toHaveText("El motivo es obligatorio.");
    await expect(page.getByLabel("Motivo (obligatorio)")).toHaveAttribute("aria-invalid", "true");
  });

  test("cancelar la confirmación (botón o Escape) no envía nada y devuelve el foco", async ({ page }) => {
    await login(page, ADMIN.email, "/bandeja");
    await page.getByRole("link", { name: /Abrir tarea Revisión/ }).first().click();
    const posts: string[] = [];
    page.on("request", (r) => r.method() === "POST" && r.url().includes("/decisions") && posts.push(r.url()));
    await page.getByLabel("Devolver").check();
    await page.getByLabel("Motivo (obligatorio)").fill("Falta documentación (dato sintético).");
    const submit = page.getByRole("button", { name: "Registrar decisión" });
    await submit.click();
    const dialog = page.getByRole("dialog", { name: /Confirmar: Devolver/ });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Cancelar" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(submit).toBeFocused();
    await submit.click();
    await dialog.getByRole("button", { name: "Cancelar" }).click();
    await expect(dialog).toBeHidden();
    expect(posts).toEqual([]);
    await expect(page.getByTestId("decision-hecha")).toHaveCount(0);
  });

  test("aprobar con motivo avanza el trámite (Idempotency-Key y CSRF por el proxy)", async ({ page }) => {
    const csp = watchCsp(page);
    await login(page, ADMIN.email, "/bandeja");
    await page.getByRole("link", { name: /Abrir tarea Revisión/ }).first().click();

    const decision = page.waitForResponse((r) => r.url().includes("/bff/api/workflow/tasks/") && r.request().method() === "POST");
    await page.getByLabel("Aprobar").check();
    await page.getByLabel("Motivo (obligatorio)").fill("Cumple los requisitos (dato sintético).");
    await page.getByRole("button", { name: "Registrar decisión" }).click();
    // Confirmación previa en un diálogo accesible: la decisión aún no se envía.
    const dialog = page.getByRole("dialog", { name: /Confirmar: Aprobar/ });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("Cumple los requisitos (dato sintético).");
    await dialog.getByRole("button", { name: "Confirmar decisión" }).click();
    const response = await decision;
    expect(response.status()).toBe(200);
    const request = response.request();
    expect(request.headers()["idempotency-key"]).toMatch(/^[0-9a-f-]{36}$/);
    expect(request.headers()["x-sigap-csrf"]).toBe("1");
    expect(request.headers()["authorization"]).toBeUndefined();

    await expect(page.getByTestId("decision-hecha")).toContainText("La tarea fue aprobada.");
    // El aviso vive en una región aria-live y el contador del menú se vuelve a pedir.
    await expect(page.locator("[aria-live=polite]").filter({ has: page.getByTestId("decision-hecha") })).toHaveCount(1);

    // La bandeja ahora tiene la tarea de Autorización del trámite aprobado y la otra de Revisión.
    await page.goto("/bandeja");
    const table = page.getByRole("table", { name: "Tareas abiertas" });
    await expect(table.getByRole("cell", { name: "Autorización", exact: true })).toBeVisible();
    await expect(table.getByRole("row")).toHaveCount(3);
    expect(csp).toEqual([]);
  });

  test("rechazar con motivo cierra el trámite", async ({ page }) => {
    await login(page, ADMIN.email, "/bandeja");
    await page.getByRole("link", { name: /Abrir tarea Revisión/ }).first().click();
    await page.getByLabel("Rechazar").check();
    await page.getByLabel("Motivo (obligatorio)").fill("No procede (dato sintético).");
    await page.getByRole("button", { name: "Registrar decisión" }).click();
    await page.getByRole("dialog", { name: /Confirmar: Rechazar/ }).getByRole("button", { name: "Confirmar decisión" }).click();
    await expect(page.getByTestId("decision-hecha")).toContainText("La tarea fue rechazada.");
  });
});
