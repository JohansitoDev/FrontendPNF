/**
 * Accesibilidad (axe: wcag2a, wcag2aa, wcag21a y wcag21aa) en claro y oscuro, con la consola del
 * navegador vigilada (errores, pageerror y violaciones de CSP hacen fallar la prueba).
 * Se ejecuta antes que inbox.spec (orden alfabético) para ver la semilla intacta.
 */
import { ADMIN_STATE, expectNoA11yViolations, setTheme, test } from "./helpers";
import { expect } from "@playwright/test";

test.use({ storageState: ADMIN_STATE });

const THEMES = ["light", "dark"] as const;

for (const theme of THEMES) {
  test.describe(`axe (${theme === "light" ? "claro" : "oscuro"})`, () => {
    test.beforeEach(async ({ context, baseURL }) => {
      await setTheme(context, baseURL!, theme);
    });

    const pages: Array<[string, string, string]> = [
      ["Inicio", "/", "Buenos|Buenas"],
      ["Mi perfil", "/perfil", "Mi perfil"],
      ["Organización", "/organizacion/sedes", "Sedes"],
      ["Catálogo (rubros)", "/catalogo/rubros", "Rubros"],
      ["Nuevo rubro", "/catalogo/rubros/nuevo", "Nuevo rubro"],
      ["Nueva sede", "/organizacion/sedes/nuevo", "Nueva sede"],
      ["Usuarios", "/administracion/usuarios", "Usuarios"],
      ["Roles", "/administracion/roles", "Roles"],
      ["Nuevo rol", "/administracion/roles/nuevo", "Nuevo rol"],
      ["Flujos de aprobación", "/administracion/flujos", "Flujos de aprobación"],
      ["Nuevo flujo", "/administracion/flujos/nuevo", "Nuevo flujo de aprobación"],
      ["Auditoría", "/auditoria", "Auditoría"],
      ["Bandeja", "/bandeja", "Bandeja de aprobación"],
      ["Novedades", "/novedades", "Novedades"],
    ];
    for (const [name, path, heading] of pages) {
      test(`${name} no tiene violaciones`, async ({ page }) => {
        await page.goto(path);
        await expect(page.getByRole("heading", { level: 1, name: new RegExp(heading) })).toBeVisible();
        await expect(page.locator("html")).toHaveClass(theme === "dark" ? /dark/ : /light/);
        await expectNoA11yViolations(page);
      });
    }

    test("detalle de la tarea, y con el diálogo de confirmación abierto, no tiene violaciones", async ({ page }) => {
      await page.goto("/bandeja");
      await page.getByRole("link", { name: /Abrir tarea Revisión/ }).first().click();
      await expect(page.getByRole("heading", { level: 1, name: /Revisión · E2E-COMPRA/ })).toBeVisible();
      await expectNoA11yViolations(page);

      await page.getByLabel("Aprobar").check();
      await page.getByLabel("Motivo (obligatorio)").fill("Revisión de accesibilidad (dato sintético).");
      await page.getByRole("button", { name: "Registrar decisión" }).click();
      await expect(page.getByRole("dialog", { name: /Confirmar/ })).toBeVisible();
      await expectNoA11yViolations(page);
      await page.getByRole("button", { name: "Cancelar" }).click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
    });

    test("estado de error de validación del detalle no tiene violaciones", async ({ page }) => {
      await page.goto("/bandeja");
      await page.getByRole("link", { name: /Abrir tarea Revisión/ }).first().click();
      await page.getByLabel("Aprobar").check();
      await page.getByRole("button", { name: "Registrar decisión" }).click();
      await expect(page.locator("#motivo-error")).toBeVisible();
      await expectNoA11yViolations(page);
    });
  });
}
