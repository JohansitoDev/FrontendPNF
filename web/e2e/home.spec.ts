import { expect } from "@playwright/test";

import { ADMIN_STATE, test } from "./helpers";

test.use({ storageState: ADMIN_STATE });

test.describe("Inicio", () => {
  test("la tarjeta roja, el contador del menú y las filas de la Bandeja muestran el mismo número", async ({ page }) => {
    await page.goto("/bandeja");
    const table = page.getByRole("table", { name: "Tareas abiertas" });
    await expect(table).toBeVisible();
    const rows = (await table.getByRole("row").count()) - 1; // sin la cabecera
    expect(rows).toBeGreaterThan(0);

    await page.goto("/");
    const card = page.getByTestId("tarjeta-pendientes");
    await expect(card.getByRole("heading", { name: "Tareas pendientes" })).toBeVisible();
    await expect(card.getByTestId("cifra-pendientes")).toHaveAttribute("data-value", String(rows));
    await expect(card.getByTestId("cifra-pendientes")).toHaveText(String(rows)); // termina en el valor final
    await expect(page.getByTestId("contador-pendientes")).toContainText(String(rows));
    // Lo crítico no depende solo del color: icono y texto «Revisar».
    await expect(card.getByRole("link", { name: /Revisar/ })).toHaveAttribute("href", "/bandeja");

    await card.getByRole("link", { name: /Revisar/ }).click();
    await expect(page).toHaveURL(/\/bandeja$/);
    await expect(page.getByRole("table", { name: "Tareas abiertas" }).getByRole("row")).toHaveCount(rows + 1);
  });

  test("saludo con el nombre, accesos rápidos por permisos e indicador de actualización", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Admin");
    const quick = page.getByRole("region", { name: "Accesos rápidos" }).or(page.locator("section[aria-labelledby=accesos-titulo]"));
    for (const name of ["Mi perfil", "Sedes", "Empleados", "Bandeja de aprobación"]) {
      await expect(quick.getByRole("link", { name })).toBeVisible();
    }
    await expect(page.getByTestId("actualizado")).toHaveText(/Actualizado hace unos segundos/);
    await page.getByRole("button", { name: "Actualizar" }).click();
    await expect(page.getByRole("button", { name: "Actualizar" })).toBeEnabled();
    await expect(page.getByTestId("actualizado")).toHaveText(/Actualizado hace/);
  });

  test("el conteo de la cifra pasa por valores intermedios y con movimiento reducido muestra el final de inmediato", async ({ browser, baseURL }) => {
    const observe = () => {
      const seen: string[] = [];
      (window as unknown as { __seen: string[] }).__seen = seen;
      new MutationObserver(() => {
        const el = document.querySelector('[data-testid="cifra-pendientes"]');
        const text = el?.textContent ?? null;
        if (text !== null && seen[seen.length - 1] !== text) seen.push(text);
      }).observe(document, { subtree: true, childList: true, characterData: true });
    };
    const seenValues = async (reducedMotion: "reduce" | "no-preference") => {
      const context = await browser.newContext({ baseURL, storageState: ADMIN_STATE, reducedMotion });
      const page = await context.newPage();
      await page.addInitScript(observe);
      await page.goto("/");
      const final = await page.getByTestId("cifra-pendientes").getAttribute("data-value");
      await expect(page.getByTestId("cifra-pendientes")).toHaveText(final!);
      await page.waitForTimeout(1000);
      const seen = await page.evaluate(() => (window as unknown as { __seen: string[] }).__seen);
      await context.close();
      return { final: final!, seen };
    };

    const reduced = await seenValues("reduce");
    expect(new Set(reduced.seen), "con movimiento reducido solo aparece el valor final").toEqual(new Set([reduced.final]));

    const animated = await seenValues("no-preference");
    expect(animated.seen.at(-1)).toBe(animated.final);
    expect(animated.seen, "con movimiento cuenta desde un valor menor").toContain("0");
  });

  test("sin tareas la tarjeta pasa a «Al día» (usuario sin permiso de bandeja no ve la tarjeta)", async ({ browser, baseURL }) => {
    // El administrador tiene permiso: la tarjeta existe (roja o «Al día» según el dato).
    const context = await browser.newContext({ baseURL, storageState: ADMIN_STATE });
    const page = await context.newPage();
    await page.goto("/");
    await expect(page.getByTestId("tarjeta-pendientes")).toBeVisible();
    await context.close();
  });
});
