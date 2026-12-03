/**
 * Documentos (fase 02, U2): política de documentos en Configuración y subida y descarga de punta a
 * punta por el BFF (streaming, CSRF, cabeceras y archivos de más de 10 MB, que `proxy.ts` truncaría).
 * Corre al final (prefijo `z-`) sobre el entorno limpio de `run-local.sh`: no hay política precargada.
 * El panel de adjuntos (`AttachmentsPanel`) se prueba con Vitest (lógica) y se verá de punta a punta
 * en U5/U6, cuando exista un recurso propietario real.
 */
import { expect, type Page } from "@playwright/test";

import { ADMIN_STATE, expectNoA11yViolations, setTheme, test } from "./helpers";

test.use({ storageState: ADMIN_STATE, expectedStatuses: [409, 412, 413, 415, 422, 428, 403] });
test.describe.configure({ mode: "serial" });

const URL = "/administracion/configuracion/documentos";

interface UploadOutcome {
  status: number;
  type: string | null;
  body: { id?: string; versions?: Array<{ sha256: string; size_bytes: number; scan_status: string; detected_type: string }> } | null;
  replayed: boolean;
}

/** Sube bytes sintéticos por el BFF desde el navegador y devuelve estado y metadatos. */
async function upload(
  page: Page,
  options: { size: number; name: string; key?: string; csrf?: boolean; path?: string },
): Promise<UploadOutcome & { sha256: string }> {
  return page.evaluate(async ({ size, name, key, csrf, path }) => {
    const bytes = new Uint8Array(size);
    for (let i = 0; i < size; i += 1) bytes[i] = (i * 31 + 7) & 0xff;
    bytes.set(new TextEncoder().encode("%PDF-1.4\n"), 0);
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    const sha256 = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
    const headers: Record<string, string> = {
      "Content-Type": "application/octet-stream",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}`,
    };
    if (key) headers["Idempotency-Key"] = key;
    if (csrf !== false) headers["X-SIGAP-CSRF"] = "1";
    const response = await fetch(`/bff/api/${path ?? "documents/files"}`, { method: "POST", headers, body: bytes });
    const text = await response.text();
    let body: unknown = null;
    try {
      body = JSON.parse(text);
    } catch {
      body = null;
    }
    const record = body as { type?: string } | null;
    return {
      status: response.status,
      type: record?.type ?? null,
      body: record as UploadOutcome["body"],
      replayed: response.headers.get("idempotency-replayed") === "true",
      sha256,
    };
  }, options);
}

test("sin política: el menú ofrece «Documentos» y la pantalla explica que no se puede subir", async ({ page }) => {
  await page.goto(URL);
  const nav = page.getByRole("navigation", { name: "Navegación principal" });
  await expect(nav.getByRole("link", { name: "Documentos" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "Política de documentos" })).toBeVisible();
  await expect(page.getByTestId("aviso-fuente-oficial")).toBeVisible();
  await expect(page.getByTestId("sin-politica")).toContainText("No hay política de documentos configurada.");
  await expectNoA11yViolations(page);

  // Sin política la subida falla cerrada (409) incluso con permiso.
  const outcome = await upload(page, { size: 64, name: "informe.pdf", key: "e2e-sin-politica-1" });
  expect(outcome.status).toBe(409);
  expect(outcome.type).toBe("/problems/document-policy-not-configured");
});

test("definir la política: validación, valores sin defecto y persistencia", async ({ page, context, baseURL }) => {
  await page.goto(URL);
  await page.getByTestId("guardar").click();
  await expect(page.getByText("Indique el tamaño máximo en MiB", { exact: false })).toBeVisible();
  await expect(page.getByText("Seleccione al menos un tipo de archivo.")).toBeVisible();
  await expect(page.getByText("Indique si se permite descargar archivos sin escanear.")).toBeVisible();
  await expect(page.getByLabel("Tamaño máximo por archivo, en MiB (obligatorio)")).toBeFocused();
  await expectNoA11yViolations(page);

  await page.getByLabel("Tamaño máximo por archivo, en MiB (obligatorio)").fill("101");
  await page.getByTestId("guardar").click();
  await expect(page.getByText("mayor que 0 y hasta 100", { exact: false })).toBeVisible();

  await page.getByLabel("Tamaño máximo por archivo, en MiB (obligatorio)").fill("0.01");
  await page.getByRole("checkbox", { name: "PDF", exact: true }).check();
  await page.getByLabel("Imagen PNG").check();
  await page.getByRole("radio", { name: "Permitir la descarga", exact: true }).check();
  await page.getByTestId("guardar").click();
  await expect(page.getByTestId("aviso-exito")).toContainText("Política de documentos creada.");

  await page.reload();
  await expect(page.getByTestId("sin-politica")).toHaveCount(0);
  await expect(page.getByLabel("Tamaño máximo por archivo, en MiB (obligatorio)")).toHaveValue("0.01");
  await expect(page.getByRole("checkbox", { name: "PDF", exact: true })).toBeChecked();
  await expect(page.getByLabel("Imagen PNG")).toBeChecked();
  await expect(page.getByLabel("Imagen JPEG")).not.toBeChecked();
  await expect(page.getByRole("radio", { name: "Permitir la descarga", exact: true })).toBeChecked();
  await expectNoA11yViolations(page);
  await setTheme(context, baseURL ?? "", "dark");
  await page.reload();
  await expectNoA11yViolations(page);
  await setTheme(context, baseURL ?? "", "light");
});

test("conflicto 412: otra modificación obliga a cargar la versión vigente", async ({ page }) => {
  await page.goto(URL);
  // Otra sesión modifica la política (If-Match con el ETag vigente) mientras esta pantalla sigue abierta.
  const status = await page.evaluate(async () => {
    const response = await fetch("/bff/api/documents/policy", {
      method: "PUT",
      headers: { "Content-Type": "application/json", "X-SIGAP-CSRF": "1", "If-Match": '"1"' },
      body: JSON.stringify({ max_size_bytes: 10486, allowed_types: ["pdf", "png"], allow_unscanned_download: false }),
    });
    return response.status;
  });
  expect(status).toBe(200);
  await page.getByLabel("Imagen JPEG").check();
  await page.getByTestId("guardar").click();
  await expect(page.getByTestId("error-formulario")).toContainText("cambió");
  await page.getByRole("button", { name: "Cargar la versión vigente" }).click();
  await expect(page.getByTestId("aviso-exito")).toContainText("Se cargó la política vigente.");
  await expect(page.getByLabel("Imagen JPEG")).not.toBeChecked();
  await expect(page.getByRole("radio", { name: "No permitir la descarga", exact: true })).toBeChecked();
  await page.getByRole("radio", { name: "Permitir la descarga", exact: true }).check(); // la descarga sin escanear se permite para la prueba siguiente
  await page.getByTestId("guardar").click();
  await expect(page.getByTestId("aviso-exito")).toContainText("Política de documentos actualizada.");
});

test("subida y descarga por el BFF: hash, límite, tipo falso, idempotencia y CSRF", async ({ page }) => {
  await page.goto(URL);

  const first = await upload(page, { size: 4096, name: "Informe de Gestión.pdf", key: "e2e-subida-1" });
  expect(first.status).toBe(201);
  const version = first.body?.versions?.[0];
  expect(version?.sha256).toBe(first.sha256);
  expect(version?.size_bytes).toBe(4096);
  expect(version?.scan_status).toBe("unscanned");
  expect(version?.detected_type).toBe("pdf");

  const replay = await upload(page, { size: 4096, name: "Informe de Gestión.pdf", key: "e2e-subida-1" });
  expect(replay.status).toBe(201);
  expect(replay.replayed).toBe(true);
  expect(replay.body?.id).toBe(first.body?.id);

  // Descarga: byte a byte, con las cabeceras seguras que el BFF reenvía solo en esta ruta.
  const download = await page.evaluate(async (id) => {
    const response = await fetch(`/bff/api/documents/files/${id}/versions/1/content`);
    const bytes = new Uint8Array(await response.arrayBuffer());
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    return {
      status: response.status,
      length: bytes.byteLength,
      sha256: [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join(""),
      disposition: response.headers.get("content-disposition"),
      nosniff: response.headers.get("x-content-type-options"),
      type: response.headers.get("content-type"),
      csp: response.headers.get("content-security-policy"),
      cache: response.headers.get("cache-control"),
    };
  }, first.body?.id);
  expect(download.status).toBe(200);
  expect(download.length).toBe(4096);
  expect(download.sha256).toBe(first.sha256);
  expect(download.type).toBe("application/pdf");
  expect(download.nosniff).toBe("nosniff");
  expect(download.disposition).toContain("attachment");
  expect(download.disposition).toContain("filename*=UTF-8''Informe%20de%20Gesti%C3%B3n.pdf");
  expect(download.csp).toContain("sandbox");
  expect(download.cache).toBe("no-store");

  // Sobre el límite de la política (10 486 bytes): 413 de la API, sin tocar el resto.
  const big = await upload(page, { size: 20_000, name: "grande.pdf", key: "e2e-subida-2" });
  expect(big.status).toBe(413);
  expect(big.type).toBe("/problems/file-too-large");
  // PDF renombrado a .png: se rechaza por el contenido real.
  const fake = await upload(page, { size: 128, name: "foto.png", key: "e2e-subida-3" });
  expect(fake.status).toBe(422);
  expect(fake.type).toBe("/problems/file-type-mismatch");
  // Sin Idempotency-Key (428) y sin la cabecera CSRF del BFF (403).
  expect((await upload(page, { size: 128, name: "a.pdf" })).status).toBe(428);
  const noCsrf = await upload(page, { size: 128, name: "a.pdf", key: "e2e-subida-4", csrf: false });
  expect(noCsrf.status).toBe(403);
  expect(noCsrf.type).toBe("/problems/csrf");
  // Otras rutas conservan el límite de 1 MiB del BFF.
  const generic = await page.evaluate(async () => {
    const response = await fetch("/bff/api/settings/rounding", {
      method: "PUT",
      headers: { "Content-Type": "application/json", "X-SIGAP-CSRF": "1", "If-Match": '"0"' },
      body: new Uint8Array(2 * 1024 * 1024),
    });
    return response.status;
  });
  expect(generic).toBe(413);
});

test("un archivo de más de 10 MB llega íntegro (el streaming no pasa por el búfer de proxy.ts)", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto(URL);
  await page.getByLabel("Tamaño máximo por archivo, en MiB (obligatorio)").fill("20");
  await page.getByTestId("guardar").click();
  await expect(page.getByTestId("aviso-exito")).toContainText("Política de documentos actualizada.");

  const size = 12 * 1024 * 1024 + 321;
  const sent = await upload(page, { size, name: "extenso.pdf", key: "e2e-grande-1" });
  expect(sent.status).toBe(201);
  expect(sent.body?.versions?.[0]?.size_bytes).toBe(size);
  expect(sent.body?.versions?.[0]?.sha256).toBe(sent.sha256);

  const downloaded = await page.evaluate(async (id) => {
    const response = await fetch(`/bff/api/documents/files/${id}/versions/1/content`);
    const bytes = new Uint8Array(await response.arrayBuffer());
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    return { status: response.status, length: bytes.byteLength, sha256: [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("") };
  }, sent.body?.id);
  expect(downloaded).toEqual({ status: 200, length: size, sha256: sent.sha256 });

  // Una nueva versión del mismo archivo.
  const second = await upload(page, { size: 2048, name: "extenso-v2.pdf", key: "e2e-grande-2", path: `documents/files/${sent.body?.id}/versions` });
  expect(second.status).toBe(201);
  expect(second.body?.versions?.map((v) => v.size_bytes)).toEqual([size, 2048]);
});
