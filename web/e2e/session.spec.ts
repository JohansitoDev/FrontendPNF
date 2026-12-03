import { expect, test } from "@playwright/test";

import { ADMIN, login, PLAIN_USER, submitKeycloakLogin, watchCsp } from "./helpers";

test.describe("inicio y cierre de sesión", () => {
  test("una ruta protegida sin sesión lleva a Keycloak y vuelve a la ruta pedida", async ({ page }) => {
    await page.goto("/bandeja");
    await expect(page).toHaveURL(/\/realms\/sigap-dev\/protocol\/openid-connect\/auth/);
    await submitKeycloakLogin(page, ADMIN.email);
    await expect(page).toHaveURL(/\/bandeja$/);
    await expect(page.getByRole("heading", { name: "Bandeja de aprobación" })).toBeVisible();
  });

  test("el login deja una cookie HttpOnly y el navegador no ve tokens", async ({ page, context }) => {
    const csp = watchCsp(page);
    await login(page, ADMIN.email);
    await expect(page.getByRole("heading", { name: "Mi perfil", level: 1 })).toBeVisible();
    await expect(page.getByText(ADMIN.email)).toBeVisible();

    const cookies = await context.cookies();
    const session = cookies.find((c) => c.name === "__Host-sigap_session");
    expect(session).toBeDefined();
    expect(session).toMatchObject({ httpOnly: true, secure: true, sameSite: "Lax", path: "/" });
    expect(cookies.some((c) => /token/i.test(c.name))).toBe(false);

    // Nada de tokens en JS, almacenamiento ni HTML.
    expect(await page.evaluate(() => document.cookie)).not.toContain("sigap_session");
    const storage = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }));
    expect(storage).not.toMatch(/token|eyJ/i);
    expect(await page.content()).not.toMatch(/access_token|refresh_token|id_token|eyJ[A-Za-z0-9_-]{10,}\./);
    expect(csp).toEqual([]);
  });

  test("cabeceras de seguridad y CSP con nonce", async ({ page }) => {
    await login(page, ADMIN.email);
    const response = await page.goto("/perfil");
    const headers = response?.headers() ?? {};
    expect(headers["content-security-policy"]).toMatch(/default-src 'self'/);
    expect(headers["content-security-policy"]).toMatch(/script-src 'self' 'nonce-[A-Za-z0-9+/=]+' 'strict-dynamic'/);
    expect(headers["content-security-policy"]).toMatch(/frame-ancestors 'none'/);
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["referrer-policy"]).toBeTruthy();
    expect(headers["permissions-policy"]).toBeTruthy();
    expect(headers["x-powered-by"]).toBeUndefined();
  });

  test("cerrar sesión borra la sesión del servidor: la cookie anterior deja de servir", async ({ page, context, browser, baseURL }) => {
    await login(page, ADMIN.email);
    const before = (await context.cookies()).find((c) => c.name === "__Host-sigap_session");
    expect(before).toBeDefined();

    await page.getByRole("button", { name: "Cerrar sesión" }).click();
    // RP-initiated logout en Keycloak y regreso a la página pública.
    await expect(page).toHaveURL(/\/sesion-cerrada$/);
    await expect(page.getByRole("heading", { name: "Sesión cerrada" })).toBeVisible();

    // En el mismo navegador ya no hay sesión (ni SSO en Keycloak): vuelve al formulario.
    await page.goto("/perfil");
    await expect(page).toHaveURL(/\/realms\/sigap-dev\/protocol\/openid-connect\/auth/);

    // Reproducir la cookie antigua en un contexto limpio tampoco funciona.
    const replay = await browser.newContext({ baseURL });
    await replay.addCookies([{ ...before!, expires: -1 }]);
    const replayPage = await replay.newPage();
    await replayPage.goto("/perfil");
    await expect(replayPage).toHaveURL(/\/realms\/sigap-dev\/protocol\/openid-connect\/auth/);
    await replay.close();
  });

  test("la protección CSRF del proxy rechaza escrituras sin Origin o sin cabecera", async ({ page }) => {
    await login(page, PLAIN_USER.email);
    // Sin cabecera personalizada ni Origin válido.
    const noHeader = await page.request.post("/bff/api/workflow/tasks/00000000-0000-7000-8000-000000000000/decisions", {
      data: { decision: "approve", reason: "x" },
    });
    expect(noHeader.status()).toBe(403);
    expect((await noHeader.json()).type).toBe("/problems/csrf");
    const wrongOrigin = await page.request.post("/bff/api/workflow/tasks/00000000-0000-7000-8000-000000000000/decisions", {
      data: { decision: "approve", reason: "x" },
      headers: { Origin: "http://evil.example.test", "X-SIGAP-CSRF": "1" },
    });
    expect(wrongOrigin.status()).toBe(403);
    // Lectura autenticada por el proxy: funciona y no expone tokens.
    const me = await page.request.get("/bff/api/me");
    expect(me.status()).toBe(200);
    expect((await me.json()).email).toBe(PLAIN_USER.email);
    expect(JSON.stringify(me.headers())).not.toMatch(/authorization|set-cookie/i);
  });

  test("el proxy sin sesión responde 401 Problem Details", async ({ playwright, baseURL }) => {
    const anonymous = await playwright.request.newContext({ baseURL });
    const response = await anonymous.get("/bff/api/me");
    expect(response.status()).toBe(401);
    expect(response.headers()["content-type"]).toContain("application/problem+json");
    await anonymous.dispose();
  });
});
