/**
 * Capturas de cada pantalla en 3 viewports, en claro y oscuro (web/e2e/.capturas/), más las mediciones
 * de diseño: sin desbordamiento horizontal y, en 1440×900, Inicio y Bandeja sin scroll vertical con la
 * semilla. Corre antes que inbox.spec (orden alfabético) para ver la semilla intacta.
 */
import fs from "node:fs";
import path from "node:path";

import { expect } from "@playwright/test";

import { ADMIN_STATE, setTheme, settled, test, VIEWPORTS } from "./helpers";

const OUT = path.resolve(__dirname, ".capturas");

type Shot = { name: string; path: string; ready: RegExp };
const SHOTS: Shot[] = [
  { name: "inicio", path: "/", ready: /Buenos|Buenas/ },
  { name: "perfil", path: "/perfil", ready: /Mi perfil/ },
  { name: "organizacion", path: "/organizacion/empleados", ready: /Empleados/ },
  { name: "bandeja", path: "/bandeja", ready: /Bandeja de aprobación/ },
  { name: "novedades", path: "/novedades", ready: /Novedades/ },
];

test.beforeAll(() => fs.mkdirSync(OUT, { recursive: true }));

for (const [vpName, viewport] of Object.entries(VIEWPORTS)) {
  for (const theme of ["light", "dark"] as const) {
    test(`capturas ${vpName} (${viewport.width}×${viewport.height}) ${theme}`, async ({ browser, baseURL }) => {
      const context = await browser.newContext({ baseURL, viewport, storageState: ADMIN_STATE, locale: "es-DO", timezoneId: "America/Santo_Domingo" });
      await setTheme(context, baseURL!, theme);
      const page = await context.newPage();
      const errors: string[] = [];
      page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
      page.on("pageerror", (e) => errors.push(e.message));

      const shots = [...SHOTS];
      for (const shot of shots) {
        await page.goto(shot.path);
        await expect(page.getByRole("heading", { level: 1, name: shot.ready })).toBeVisible();
        await settled(page);
        // Sin desbordamiento horizontal en ningún viewport.
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(overflow, `${shot.name}: desbordamiento horizontal`).toBeLessThanOrEqual(0);
        if (vpName === "escritorio" && (shot.name === "inicio" || shot.name === "bandeja")) {
          const fits = await page.evaluate(() => ({ scroll: document.documentElement.scrollHeight, inner: window.innerHeight }));
          expect(fits.scroll, `${shot.name} cabe sin scroll vertical`).toBeLessThanOrEqual(fits.inner);
        }
        await page.screenshot({ path: path.join(OUT, `${shot.name}-${vpName}-${theme}.png`), fullPage: true });
      }

      // Detalle de la tarea (y el menú móvil abierto, que es otra pantalla en 390 px).
      await page.goto("/bandeja");
      await page.getByRole("link", { name: /Abrir tarea Revisión/ }).first().click();
      await expect(page.getByRole("heading", { level: 1, name: /Revisión · E2E-COMPRA/ })).toBeVisible();
      await settled(page);
      await page.screenshot({ path: path.join(OUT, `detalle-${vpName}-${theme}.png`), fullPage: true });
      await page.getByLabel("Aprobar").check();
      await page.getByLabel("Motivo (obligatorio)").fill("Motivo de ejemplo para la captura (dato sintético).");
      await page.getByRole("button", { name: "Registrar decisión" }).click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await page.screenshot({ path: path.join(OUT, `confirmacion-${vpName}-${theme}.png`) });
      await page.getByRole("button", { name: "Cancelar" }).click();

      if (vpName === "movil") {
        await page.goto("/");
        await page.getByRole("button", { name: "Menú" }).click();
        await expect(page.getByRole("navigation", { name: "Navegación principal" })).toBeVisible();
        await page.screenshot({ path: path.join(OUT, `menu-movil-${vpName}-${theme}.png`) });
      }
      expect(errors, "consola sin errores").toEqual([]);
      await context.close();
    });
  }
}
