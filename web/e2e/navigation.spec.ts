import { expect } from "@playwright/test";

import { ADMIN_STATE, setTheme, test, THEME_COOKIE, VIEWPORTS } from "./helpers";

test.use({ storageState: ADMIN_STATE });

test.describe("indicador de página activa", () => {
  const indicatorTop = (page: import("@playwright/test").Page) =>
    page.getByTestId("nav-indicator").evaluate((el) => el.getBoundingClientRect().top);

  for (const reducedMotion of ["no-preference", "reduce"] as const) {
    test(`se desliza hasta el enlace activo al navegar (movimiento: ${reducedMotion})`, async ({ browser, baseURL }) => {
      const context = await browser.newContext({ baseURL, storageState: ADMIN_STATE, reducedMotion });
      const page = await context.newPage();
      await page.goto("/");
      const nav = page.getByRole("navigation", { name: "Navegación principal" });
      await expect(nav.getByRole("link", { name: "Inicio" })).toHaveAttribute("aria-current", "page");
      const linkTop = (name: string) => nav.getByRole("link", { name }).evaluate((el) => el.getBoundingClientRect().top);

      const before = await indicatorTop(page);
      await nav.getByRole("link", { name: "Empleados" }).click();
      await expect(page).toHaveURL(/\/organizacion\/empleados$/);
      await expect(nav.getByRole("link", { name: "Empleados" })).toHaveAttribute("aria-current", "page");
      await expect(nav.getByRole("link", { name: "Inicio" })).not.toHaveAttribute("aria-current", "page");
      // La posición cambia y termina alineada con el enlace activo.
      await expect.poll(() => indicatorTop(page)).not.toBe(before);
      const target = await linkTop("Empleados");
      await expect.poll(async () => Math.abs((await indicatorTop(page)) - target)).toBeLessThan(2);
      await context.close();
    });
  }
});

test.describe("menú móvil", () => {
  test.use({ viewport: VIEWPORTS.movil });

  test("se abre, se cierra con Escape y devuelve el foco al botón", async ({ page }) => {
    await page.goto("/");
    const button = page.getByRole("button", { name: "Menú" });
    const nav = page.getByRole("navigation", { name: "Navegación principal" });
    await expect(button).toHaveAttribute("aria-expanded", "false");
    await expect(button).toHaveAttribute("aria-controls", "menu-principal");
    await expect(nav).toBeHidden();

    await button.click();
    await expect(button).toHaveAttribute("aria-expanded", "true");
    await expect(nav).toBeVisible();
    // El foco pasa al primer enlace del menú.
    await expect(nav.getByRole("link").first()).toBeFocused();

    await page.keyboard.press("Escape");
    await expect(button).toHaveAttribute("aria-expanded", "false");
    await expect(nav).toBeHidden();
    await expect(button).toBeFocused();

    // Seguir un enlace cierra el menú.
    await button.click();
    await nav.getByRole("link", { name: "Mi perfil" }).click();
    await expect(page).toHaveURL(/\/perfil$/);
    await expect(nav).toBeHidden();
  });

  test("las tablas pasan a tarjetas con el nombre de la columna en cada fila", async ({ page }) => {
    await page.goto("/organizacion/sedes");
    const cell = page.getByRole("cell", { name: /Sede Norte/ });
    await expect(cell).toBeVisible();
    // El encabezado de columna queda fuera de la vista y cada celda trae su etiqueta.
    expect(await cell.getAttribute("data-label")).toBe("Nombre");
    expect(await cell.evaluate((el) => getComputedStyle(el).display)).toBe("flex");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });
});

test.describe("modo oscuro", () => {
  test("el conmutador persiste tras recargar (cookie leída por el servidor, sin script inline)", async ({ page, context }) => {
    await page.goto("/perfil");
    const html = page.locator("html");
    await expect(html).not.toHaveClass(/dark/);
    await page.getByRole("button", { name: "Oscuro" }).click();
    await expect(html).toHaveClass(/dark/);
    await expect(page.getByRole("button", { name: "Oscuro" })).toHaveAttribute("aria-pressed", "true");

    const cookie = (await context.cookies()).find((c) => c.name === THEME_COOKIE);
    expect(cookie).toMatchObject({ value: "dark", httpOnly: false, sameSite: "Lax", path: "/" });

    // El servidor ya entrega la clase en el HTML (sin parpadeo): se comprueba en la respuesta cruda.
    const response = await page.request.get("/perfil");
    expect(await response.text()).toMatch(/<html[^>]*class="dark"/);
    await page.reload();
    await expect(html).toHaveClass(/dark/);
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe("rgb(11, 18, 32)");

    await page.getByRole("button", { name: "Claro" }).click();
    await expect(html).toHaveClass(/light/);
    await page.reload();
    await expect(html).toHaveClass(/light/);
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe("rgb(255, 255, 255)");
  });

  test("«Sistema» sigue prefers-color-scheme y una cookie inválida se trata como «Sistema»", async ({ browser, baseURL }) => {
    for (const [scheme, expected] of [["dark", "rgb(11, 18, 32)"], ["light", "rgb(255, 255, 255)"]] as const) {
      const context = await browser.newContext({ baseURL, storageState: ADMIN_STATE, colorScheme: scheme });
      await context.addCookies([{ name: THEME_COOKIE, value: "<script>", url: baseURL! }]);
      const page = await context.newPage();
      await page.goto("/perfil");
      expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe(expected);
      await setTheme(context, baseURL!, "system");
      await page.reload();
      await expect(page.getByRole("button", { name: "Sistema" })).toHaveAttribute("aria-pressed", "true");
      expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe(expected);
      await context.close();
    }
  });
});

test.describe("Novedades y versión", () => {
  test("/novedades muestra la versión 0.2.0 y el pie del menú la enlaza", async ({ page }) => {
    await page.goto("/perfil");
    await expect(page.getByTestId("version")).toHaveText("v0.2.0");
    await page.getByRole("link", { name: /Novedades/ }).click();
    await expect(page).toHaveURL(/\/novedades$/);
    await expect(page.getByRole("heading", { level: 1, name: "Novedades" })).toBeVisible();
    await expect(page.getByTestId("version-actual")).toHaveText("0.2.0");
    await expect(page.getByTestId("version-0.2.0").getByRole("heading", { name: /Versión 0\.2\.0/ })).toBeVisible();
    await expect(page.getByTestId("version-0.1.0")).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Migas de pan" })).toContainText("Novedades");
  });
});

test.describe("migas de pan", () => {
  test("reflejan la ruta y la página actual lleva aria-current", async ({ page }) => {
    await page.goto("/organizacion/sedes");
    const crumbs = page.getByRole("navigation", { name: "Migas de pan" });
    await expect(crumbs).toContainText("Inicio");
    await expect(crumbs).toContainText("Organización");
    await expect(crumbs.locator("[aria-current=page]")).toHaveText("Sedes");
    await crumbs.getByRole("link", { name: "Inicio" }).click();
    await expect(page).toHaveURL(/\/$/);
  });
});
