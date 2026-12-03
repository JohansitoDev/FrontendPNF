/**
 * Un usuario sin permisos de administración no ve botones de crear ni editar (U12). La API sigue
 * siendo la autoridad: aquí solo se comprueba que la UI no ofrece lo que el servidor rechazaría.
 * Corre al final: concede el rol de solo lectura (E2E-LECTOR) al usuario que hasta entonces no tenía roles.
 */
import { expect } from "@playwright/test";

import { grantRole } from "./api-cli";
import { expectNoA11yViolations, login, PLAIN_USER, test } from "./helpers";

test.describe.configure({ mode: "serial" });
test.use({ expectedStatuses: [403] }); // la escritura directa por el BFF se rechaza a propósito

test("sin roles no hay Catálogo en el menú y las rutas de administración responden «Acceso denegado»", async ({ page }) => {
  await login(page, PLAIN_USER.email);
  const nav = page.getByRole("navigation", { name: "Navegación principal" });
  await expect(nav.getByRole("heading", { name: "Catálogo" })).toHaveCount(0);
  for (const path of ["/catalogo/rubros", "/catalogo/rubros/nuevo", "/organizacion/departamentos/nuevo"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: "Acceso denegado" })).toBeVisible();
    await expect(page.getByTestId("boton-nuevo")).toHaveCount(0);
  }
});

test("con solo lectura se consulta pero no se ofrece crear ni editar", async ({ page }) => {
  await grantRole(PLAIN_USER.email, "E2E-LECTOR");
  await login(page, PLAIN_USER.email, "/catalogo/rubros");
  const nav = page.getByRole("navigation", { name: "Navegación principal" });
  await expect(nav.getByRole("link", { name: "Rubros" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "Rubros" })).toBeVisible();
  await expect(page.getByTestId("boton-nuevo")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Nuevo rubro" })).toHaveCount(0);

  // Detalle de un rubro creado por el administrador: solo lectura, sin formulario ni botones.
  await page.getByRole("table", { name: "Rubros" }).getByRole("link").first().click();
  await expect(page.getByTestId("solo-lectura")).toBeVisible();
  await expect(page.getByRole("button", { name: "Guardar cambios" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Desactivar|Reactivar/ })).toHaveCount(0);
  await expectNoA11yViolations(page);

  // El alta se ofrece solo con permiso: la ruta responde «Acceso denegado» y la API rechazaría el POST.
  await page.goto("/catalogo/rubros/nuevo");
  await expect(page.getByRole("heading", { name: "Acceso denegado" })).toBeVisible();

  for (const path of ["/organizacion/sedes", "/organizacion/departamentos", "/organizacion/ubicaciones", "/organizacion/empleados"]) {
    await page.goto(path);
    await expect(page.getByTestId("boton-nuevo")).toHaveCount(0);
  }
  await page.goto("/organizacion/sedes");
  await page.getByRole("table").getByRole("link").first().click();
  await expect(page.getByTestId("solo-lectura")).toBeVisible();

  // Sin permisos de identidad ni de auditoría (U13): ni menú ni acceso por URL.
  await expect(nav.getByRole("heading", { name: "Administración" })).toHaveCount(0);
  await expect(nav.getByRole("heading", { name: "Auditoría" })).toHaveCount(0);
  // Sin permisos de workflow.definition.* (U14): ni enlace «Flujos de aprobación» ni acceso por URL.
  await expect(nav.getByRole("link", { name: "Flujos de aprobación" })).toHaveCount(0);
  for (const path of ["/administracion/usuarios", "/administracion/roles", "/administracion/roles/nuevo", "/administracion/flujos", "/administracion/flujos/nuevo", "/auditoria"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: "Acceso denegado" })).toBeVisible();
  }

  // Sin permisos settings.* (fase 02, U1): ni sección «Configuración» ni acceso por URL, y la API responde 403.
  await expect(nav.getByRole("heading", { name: "Configuración" })).toHaveCount(0);
  for (const slug of ["formatos-de-codigo", "monedas", "impuestos", "redondeo", "documentos"]) {
    await page.goto(`/administracion/configuracion/${slug}`);
    await expect(page.getByRole("heading", { name: "Acceso denegado" })).toBeVisible();
    await expect(page.getByTestId("boton-nuevo")).toHaveCount(0);
  }
  const settingsStatus = await page.evaluate(async () => {
    const read = await fetch("/bff/api/settings/currencies", { headers: { "X-SIGAP-CSRF": "1" } });
    const write = await fetch("/bff/api/settings/rounding", {
      method: "PUT",
      headers: { "Content-Type": "application/json", "X-SIGAP-CSRF": "1", "If-Match": '"0"' },
      body: JSON.stringify({ mode: "ROUND_UP", apply_at: "line" }),
    });
    return [read.status, write.status];
  });
  expect(settingsStatus).toEqual([403, 403]);

  // Sin permisos documents.* (fase 02, U2): ni «Documentos» en el menú ni política legible ni subida por el BFF.
  await expect(nav.getByRole("link", { name: "Documentos" })).toHaveCount(0);
  const documentsStatus = await page.evaluate(async () => {
    const policy = await fetch("/bff/api/documents/policy");
    const upload = await fetch("/bff/api/documents/files", {
      method: "POST",
      headers: { "Content-Type": "application/octet-stream", "Content-Disposition": "attachment; filename*=UTF-8''a.pdf", "Idempotency-Key": "lector-subida-1", "X-SIGAP-CSRF": "1" },
      body: new TextEncoder().encode("%PDF-1.4"),
    });
    return [policy.status, upload.status];
  });
  expect(documentsStatus).toEqual([403, 403]);

  // Aunque se intente la escritura directa por el BFF, la API responde 403.
  const forbidden = await page.evaluate(async () => {
    const response = await fetch("/bff/api/brands", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-SIGAP-CSRF": "1" },
      body: JSON.stringify({ code: "NOPE-1", name: "No permitida" }),
    });
    return response.status;
  });
  expect(forbidden).toBe(403);
});
