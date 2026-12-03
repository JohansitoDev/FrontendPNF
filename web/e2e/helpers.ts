import path from "node:path";

import AxeBuilder from "@axe-core/playwright";
import { test as base, expect, type BrowserContext, type Page } from "@playwright/test";

export const ADMIN = { email: "admin.dev@example.test", name: "Admin Desarrollo" };
export const PLAIN_USER = { email: "usuario.dev@example.test", name: "Usuario Desarrollo" };

export function password(): string {
  const value = process.env.SIGAP_DEV_USERS_PASSWORD;
  if (!value) throw new Error("Falta SIGAP_DEV_USERS_PASSWORD (use web/e2e/run-local.sh)");
  return value;
}

/** Rellena el formulario real de Keycloak (la página ya debe estar en el proveedor). */
export async function submitKeycloakLogin(page: Page, email: string): Promise<void> {
  await page.locator('input[name="username"]').fill(email);
  await page.locator('input[name="password"]').fill(password());
  await page.locator("#kc-login").click();
}

/** Inicia sesión por el flujo real: /auth/login -> Keycloak -> /auth/callback -> destino. */
export async function login(page: Page, email: string, returnTo = "/perfil"): Promise<void> {
  await page.goto(`/auth/login?returnTo=${encodeURIComponent(returnTo)}`);
  await expect(page).toHaveURL(/\/realms\/sigap-dev\/protocol\/openid-connect\/auth/);
  await submitKeycloakLogin(page, email);
  // returnTo es un literal de la prueba y se escapa antes de construir la expresión (no es entrada de usuario).
  // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp
  await expect(page).toHaveURL(new RegExp(`${returnTo.replace(/[/\\^$*+?.()|[\]{}]/g, "\\$&")}$`));
}

/** Recoge los mensajes de consola de CSP para comprobar que la política no bloquea nada. */
export function watchCsp(page: Page): string[] {
  const violations: string[] = [];
  page.on("console", (message) => {
    if (/content security policy|refused to (load|execute|apply)/i.test(message.text())) {
      violations.push(message.text());
    }
  });
  return violations;
}

// --- U11: sesión compartida, consola sin errores, tema y axe -----------------------------------

/** Estado de sesión del administrador guardado por global-setup (se borra con `.run` al terminar). */
export const ADMIN_STATE = path.resolve(__dirname, ".run/admin.json");

export const VIEWPORTS = {
  escritorio: { width: 1440, height: 900 },
  tableta: { width: 1024, height: 768 },
  movil: { width: 390, height: 844 },
} as const;

export const THEME_COOKIE = "sigap_theme";

/** Fija la cookie de tema como lo haría el conmutador (el servidor la lee y pone la clase en <html>). */
export async function setTheme(context: BrowserContext, baseURL: string, theme: "light" | "dark" | "system"): Promise<void> {
  await context.addCookies([{ name: THEME_COOKIE, value: theme, url: baseURL }]);
}

/**
 * `test` con consola vigilada: falla si hay mensajes `console.error`, errores de página (`pageerror`) o
 * violaciones de CSP en cualquier página que abra el test.
 */
export const test = base.extend<{ consoleErrors: string[]; expectedStatuses: number[] }>({
  /**
   * Estados HTTP de error que la prueba provoca a propósito (409, 412, 403...): Chromium los registra en
   * la consola como «Failed to load resource» y no deben contar como errores de la aplicación.
   */
  expectedStatuses: [[], { option: true }],
  consoleErrors: [
    async ({ page, expectedStatuses }, use) => {
      const errors: string[] = [];
      page.on("console", (message) => {
        const text = message.text();
        const expected = expectedStatuses.some((status) => text === `Failed to load resource: the server responded with a status of ${status} ()` || text.startsWith(`Failed to load resource: the server responded with a status of ${status} (`));
        if (expected) return;
        if (message.type() === "error" || /content security policy|refused to (load|execute|apply)/i.test(text)) {
          errors.push(`console.${message.type()}: ${text}`);
        }
      });
      page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
      await use(errors);
      expect(errors, "La consola del navegador no debe tener errores").toEqual([]);
    },
    { auto: true },
  ],
});

/** Espera a que no haya animaciones ni transiciones en curso (las terminadas no cuentan). */
export async function settled(page: Page): Promise<void> {
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
  // La cifra de Inicio cuenta con requestAnimationFrame (no es una animación CSS): espera su valor final.
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-testid="cifra-pendientes"]');
    return !el || el.textContent === el.getAttribute("data-value");
  });
}

/** axe con las etiquetas WCAG 2.0/2.1 A y AA; espera a que terminen las animaciones de entrada. */
export async function expectNoA11yViolations(page: Page): Promise<void> {
  await settled(page);
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  const summary = results.violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
  expect(summary, "Violaciones de accesibilidad").toEqual([]);
}
