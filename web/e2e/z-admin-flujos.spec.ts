/**
 * Flujos de aprobación (U14): crear una definición con dos pasos y transiciones (una con condición),
 * guardar el borrador, publicar, crear una versión nueva (copia), editarla con conflicto 412 y el rechazo
 * de un segundo borrador. Corre al final (prefijo `z-`) sobre el realm limpio de `run-local.sh`: crea una
 * definición propia y no toca la de la semilla de la Bandeja.
 */
import { expect, type Page } from "@playwright/test";

import { ADMIN_STATE, expectNoA11yViolations, setTheme, test } from "./helpers";

test.use({ storageState: ADMIN_STATE, expectedStatuses: [409, 412] }); // el segundo borrador y el conflicto se provocan a propósito
test.describe.configure({ mode: "serial" });

const SUFFIX = Date.now().toString(36).toUpperCase().slice(-5);
const flow = { code: `Z-FLUJO-${SUFFIX}`, name: `Flujo E2E ${SUFFIX}` };
const ROLE_LABEL = "E2E-ADMIN · Administrador E2E (sintético)";

let detailUrl = "";
let version1Url = "";

async function addTransition(page: Page, n: number, from: string, decision: "Aprobar" | "Devolver" | "Rechazar", destination: string) {
  await page.getByTestId("agregar-transicion").click();
  await page.getByLabel(`Paso de origen de la transición ${n}`).selectOption({ label: from });
  await page.getByLabel(`Decisión de la transición ${n}`).selectOption({ label: decision });
  await page.getByLabel(`Destino de la transición ${n}`).selectOption({ label: destination });
}

test("el listado muestra los flujos y el botón «Nuevo flujo»", async ({ page }) => {
  await page.goto("/administracion/flujos");
  await expect(page.getByRole("heading", { level: 1, name: "Flujos de aprobación" })).toBeVisible();
  await expect(page.getByTestId("flujo-E2E-COMPRA")).toBeVisible();
  await expect(page.getByTestId("boton-nuevo")).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Navegación principal" });
  await expect(nav.getByRole("link", { name: "Flujos de aprobación" })).toBeVisible();
  await page.getByRole("searchbox", { name: "Buscar" }).fill("compra");
  await expect(page).toHaveURL(/q=compra/);
  await expect(page.getByTestId("flujo-E2E-COMPRA")).toBeVisible();
});

test("crear un flujo valida en el cliente y guarda la versión 1 en borrador", async ({ page, context, baseURL }) => {
  await page.goto("/administracion/flujos/nuevo");
  await expect(page.getByRole("heading", { level: 1, name: "Nuevo flujo de aprobación" })).toBeVisible();
  await expectNoA11yViolations(page);

  // Validación de conveniencia: el foco va al primer campo con error.
  await page.getByTestId("guardar").click();
  await expect(page.getByText("El código es obligatorio.")).toBeVisible();
  await expect(page.getByLabel("Código (obligatorio)")).toBeFocused();
  await expect(page.getByText("El código del paso es obligatorio.")).toBeVisible();
  await expect(page.getByTestId("resumen-errores")).toBeVisible();

  await page.getByLabel("Código (obligatorio)").fill(flow.code.toLowerCase());
  await expect(page.getByLabel("Código (obligatorio)")).toHaveValue(flow.code);
  await page.getByLabel("Nombre (obligatorio)").fill(flow.name);

  await page.getByLabel("Código del paso 1").fill("revision");
  await page.getByLabel("Nombre del paso 1").fill("Revisión");
  await page.getByLabel("Rol que decide el paso 1").selectOption({ label: ROLE_LABEL });
  await page.getByTestId("agregar-paso").click();
  await expect(page.getByLabel("Código del paso 2")).toBeFocused(); // el foco va a la fila nueva
  await expect(page.getByTestId("anuncio")).toHaveText("Paso 2 agregado.");
  await page.getByLabel("Código del paso 2").fill("revision"); // duplicado a propósito
  await page.getByLabel("Nombre del paso 2").fill("Autorización");
  await page.getByLabel("Rol que decide el paso 2").selectOption({ label: ROLE_LABEL });
  await page.getByTestId("guardar").click();
  await expect(page.getByText("El código ya se usa en otro paso.")).toBeVisible();
  await page.getByLabel("Código del paso 2").fill("autorizacion");

  // Antes de agregar transiciones, el aviso de publicación lista lo que falta.
  await expect(page.getByTestId("avisos-publicacion")).toContainText("no tiene una transición «Aprobar»");

  await addTransition(page, 1, "Revisión (revision)", "Aprobar", "Paso: Autorización (autorizacion)");
  await page.getByLabel("Solo si se cumple una condición (transición 1)").check();
  await page.getByLabel("Campo del contexto (transición 1)").fill("Monto");
  await page.getByLabel("Operador (transición 1)").selectOption({ label: "es mayor o igual que" });
  await page.getByLabel("Valor (transición 1)").fill("abc");
  await page.getByTestId("guardar").click();
  await expect(page.getByText("Minúsculas, dígitos y guion bajo; empieza por letra (máximo 63).")).toBeVisible();
  await expect(page.getByText("Indique un entero o un decimal (por ejemplo 1500 o 1500.50).")).toBeVisible();
  await page.getByLabel("Campo del contexto (transición 1)").fill("monto");
  await page.getByLabel("Valor (transición 1)").fill("1000");

  await addTransition(page, 2, "Revisión (revision)", "Aprobar", "Paso: Autorización (autorizacion)");
  await addTransition(page, 3, "Revisión (revision)", "Rechazar", "Resultado: Rechazada");
  await addTransition(page, 4, "Autorización (autorizacion)", "Aprobar", "Resultado: Aprobada");
  await addTransition(page, 5, "Autorización (autorizacion)", "Rechazar", "Resultado: Rechazada");
  await addTransition(page, 6, "Autorización (autorizacion)", "Devolver", "Paso: Revisión (revision)");
  await expect(page.getByTestId("avisos-publicacion")).toHaveCount(0);

  // Un destino inválido para la decisión se descarta al cambiarla (`reject` solo termina en un resultado).
  await page.getByLabel("Decisión de la transición 6").selectOption({ label: "Rechazar" });
  await expect(page.getByLabel("Destino de la transición 6")).toHaveValue("");
  await page.getByLabel("Decisión de la transición 6").selectOption({ label: "Devolver" });
  await page.getByLabel("Destino de la transición 6").selectOption({ label: "Paso: Revisión (revision)" });

  await expectNoA11yViolations(page);
  await setTheme(context, baseURL!, "dark");
  await page.reload();
  await expectNoA11yViolations(page); // formulario vacío en modo oscuro
  await setTheme(context, baseURL!, "light");
  await page.reload();
  // La recarga descarta el formulario: se repite solo lo necesario.
  await page.getByLabel("Código (obligatorio)").fill(flow.code);
  await page.getByLabel("Nombre (obligatorio)").fill(flow.name);
  await page.getByLabel("Código del paso 1").fill("revision");
  await page.getByLabel("Nombre del paso 1").fill("Revisión");
  await page.getByLabel("Rol que decide el paso 1").selectOption({ label: ROLE_LABEL });
  await page.getByTestId("agregar-paso").click();
  await page.getByLabel("Código del paso 2").fill("autorizacion");
  await page.getByLabel("Nombre del paso 2").fill("Autorización");
  await page.getByLabel("Rol que decide el paso 2").selectOption({ label: ROLE_LABEL });
  await addTransition(page, 1, "Revisión (revision)", "Aprobar", "Paso: Autorización (autorizacion)");
  await page.getByLabel("Solo si se cumple una condición (transición 1)").check();
  await page.getByLabel("Campo del contexto (transición 1)").fill("monto");
  await page.getByLabel("Operador (transición 1)").selectOption({ label: "es mayor o igual que" });
  await page.getByLabel("Valor (transición 1)").fill("1000");
  await addTransition(page, 2, "Revisión (revision)", "Aprobar", "Paso: Autorización (autorizacion)");
  await addTransition(page, 3, "Revisión (revision)", "Rechazar", "Resultado: Rechazada");
  await addTransition(page, 4, "Autorización (autorizacion)", "Aprobar", "Resultado: Aprobada");
  await addTransition(page, 5, "Autorización (autorizacion)", "Rechazar", "Resultado: Rechazada");
  await addTransition(page, 6, "Autorización (autorizacion)", "Devolver", "Paso: Revisión (revision)");
  await page.getByTestId("guardar").click();

  await expect(page.getByTestId("aviso-exito")).toContainText("Flujo creado");
  await expect(page.getByRole("heading", { level: 1, name: new RegExp(`${flow.name} · Versión 1`) })).toBeVisible();
  version1Url = new URL(page.url()).pathname;
  detailUrl = version1Url.replace(/\/versiones\/.*$/, "");
});

test("la versión muestra pasos con el rol por nombre, transiciones y el recorrido", async ({ page, context, baseURL }) => {
  for (const theme of ["light", "dark"] as const) {
    await setTheme(context, baseURL!, theme);
    await page.goto(version1Url);
    await expect(page.getByTestId("version-congelada")).toHaveCount(0);
    const recorrido = page.getByTestId("recorrido");
    await expect(recorrido.getByTestId("recorrido-revision")).toContainText("Decide: E2E-ADMIN · Administrador E2E (sintético)");
    await expect(recorrido.getByTestId("recorrido-revision")).toContainText("Aprobar → Paso «Autorización»");
    await expect(recorrido.getByTestId("recorrido-revision")).toContainText("si monto es mayor o igual que 1000");
    await expect(recorrido.getByTestId("recorrido-revision")).toContainText("Rechazar → Resultado: Rechazada");
    await expect(recorrido.getByTestId("recorrido-autorizacion")).toContainText("Devolver → Paso «Revisión»");
    const steps = page.getByRole("table", { name: "Pasos de la versión 1" });
    await expect(steps.getByTestId("paso-revision")).toContainText("E2E-ADMIN · Administrador E2E (sintético)");
    await expect(page.getByRole("table", { name: "Transiciones de la versión 1" }).getByRole("row")).toHaveCount(7);
    await expectNoA11yViolations(page);
  }
  await setTheme(context, baseURL!, "light");
  await page.goto(detailUrl);
  await expect(page.getByTestId("sin-version-vigente")).toBeVisible();
  await expect(page.getByTestId("version-1")).toContainText("Borrador");
  await expectNoA11yViolations(page);
});

test("editar el borrador y guardarlo; un código de flujo duplicado se señala en el campo", async ({ page }) => {
  await page.goto(version1Url);
  await page.getByTestId("editar-borrador").click();
  await expect(page.getByRole("heading", { level: 1, name: "Editar borrador de la versión 1" })).toBeVisible();
  await expect(page.getByLabel("Nombre del paso 2")).toHaveValue("Autorización");
  await page.getByLabel("Nombre del paso 2").fill("Autorización final");
  await page.getByTestId("guardar").click();
  await expect(page.getByTestId("aviso-exito")).toContainText("Borrador guardado.");

  await page.goto("/administracion/flujos/nuevo");
  await page.getByLabel("Código (obligatorio)").fill(flow.code);
  await page.getByLabel("Nombre (obligatorio)").fill("Duplicado");
  await page.getByLabel("Código del paso 1").fill("a");
  await page.getByLabel("Nombre del paso 1").fill("A");
  await page.getByLabel("Rol que decide el paso 1").selectOption({ label: ROLE_LABEL });
  await page.getByTestId("guardar").click();
  await expect(page.getByText("Ya existe una definición con ese código.")).toBeVisible();
  await expect(page.getByLabel("Código (obligatorio)")).toBeFocused();
});

test("publicar pide confirmación, congela la versión y la marca como vigente", async ({ page, context, baseURL }) => {
  await page.goto(version1Url);
  await page.getByTestId("publicar").click();
  const dialog = page.getByRole("dialog", { name: /Publicar la versión 1/ });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("queda congelada");
  await expect(dialog).toContainText("conservan la versión");
  await expectNoA11yViolations(page);
  await setTheme(context, baseURL!, "dark");
  await page.reload();
  await page.getByTestId("publicar").click();
  await expectNoA11yViolations(page);
  await page.getByRole("button", { name: "Cancelar" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByTestId("publicar").click();
  await page.getByRole("button", { name: "Publicar versión" }).click();

  await expect(page.getByTestId("aviso-publicada")).toBeVisible();
  await expect(page.getByTestId("version-congelada")).toBeVisible();
  await expect(page.getByTestId("publicar")).toHaveCount(0);
  await expect(page.getByTestId("editar-borrador")).toHaveCount(0);
  await setTheme(context, baseURL!, "light");

  // La edición directa de una versión publicada no se ofrece.
  await page.goto(`${version1Url}/editar`);
  await expect(page.getByTestId("version-publicada")).toBeVisible();
  await page.goto(detailUrl);
  await expect(page.getByTestId("version-1")).toContainText("Publicada");
  await expect(page.getByTestId("version-1")).toContainText("Vigente");
  await expect(page.getByTestId("sin-version-vigente")).toHaveCount(0);
});

test("una versión nueva copia la última, solo admite un borrador y el conflicto 412 se resuelve", async ({ page, context }) => {
  await page.goto(detailUrl);
  await page.getByTestId("nueva-version").click();
  await expect(page.getByRole("heading", { level: 1, name: "Editar borrador de la versión 2" })).toBeVisible();
  const editUrl = page.url();
  await expect(page.getByLabel("Nombre del paso 2")).toHaveValue("Autorización final"); // copia de la versión 1
  await expect(page.getByLabel("Valor (transición 1)")).toHaveValue("1000");
  await expectNoA11yViolations(page);

  // Segundo borrador: la API lo rechaza y se ofrece ir al existente.
  await page.goto(detailUrl);
  await expect(page.getByTestId("version-2")).toContainText("Borrador");
  await page.getByTestId("nueva-version").click();
  await expect(page.getByTestId("error-nueva-version")).toContainText("Ya existe un borrador");
  await expect(page.getByTestId("ir-al-borrador")).toBeVisible();
  await expectNoA11yViolations(page);
  await page.getByTestId("ir-al-borrador").click();
  await expect(page.getByRole("heading", { level: 1, name: new RegExp("Versión 2") })).toBeVisible();

  // Conflicto: dos pestañas editan el mismo borrador.
  await page.goto(editUrl);
  await expect(page.getByLabel("Nombre del paso 1")).toHaveValue("Revisión");
  const other = await context.newPage();
  await other.goto(editUrl);
  await other.getByLabel("Nombre del paso 1").fill("Revisión de la otra pestaña");
  await other.getByTestId("guardar").click();
  await expect(other.getByTestId("aviso-exito")).toBeVisible();
  await other.close();

  await page.getByLabel("Nombre del paso 1").fill("Revisión propia");
  await page.getByTestId("guardar").click();
  await expect(page.getByTestId("conflicto-version")).toBeVisible();
  await expectNoA11yViolations(page);
  await page.getByRole("button", { name: "Cargar la versión vigente" }).click();
  await expect(page.getByLabel("Nombre del paso 1")).toHaveValue("Revisión de la otra pestaña");
  await expect(page.getByTestId("conflicto-version")).toHaveCount(0);
  await page.getByLabel("Nombre del paso 1").fill("Revisión final");
  await page.getByTestId("guardar").click();
  await expect(page.getByTestId("aviso-exito")).toContainText("Borrador guardado.");
});

test("quitar un paso, reordenar transiciones y publicar la versión 2 la deja vigente", async ({ page }) => {
  await page.goto(detailUrl);
  await page.getByRole("link", { name: /Ver la versión 2/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: /Versión 2/ })).toBeVisible();
  await expect(page.getByTestId("recorrido-revision")).toContainText("Revisión final");
  await page.getByTestId("editar-borrador").click();

  // Subir y bajar la transición condicionada no cambia los avisos, pero sí el orden: bajarla deja la condición después del respaldo.
  await page.getByRole("button", { name: "Bajar la transición 1" }).click();
  await expect(page.getByTestId("avisos-publicacion")).toContainText("única y la última");
  await expect(page.getByRole("button", { name: "Bajar la transición 2" })).toBeFocused(); // el foco sigue al botón movido
  await expect(page.getByTestId("anuncio")).toHaveText("Transición 1 movida a la posición 2.");
  await page.getByRole("button", { name: "Subir la transición 2" }).click();
  await expect(page.getByTestId("avisos-publicacion")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Bajar la transición 1" })).toBeFocused(); // «Subir» quedó deshabilitado: va al opuesto

  // Agregar y quitar una transición mueve el foco a la fila nueva y luego a la anterior.
  await page.getByTestId("agregar-transicion").click();
  await expect(page.getByLabel("Paso de origen de la transición 7")).toBeFocused();
  await expect(page.getByTestId("anuncio")).toHaveText("Transición 7 agregada.");
  await page.getByRole("button", { name: "Quitar la transición 7" }).click();
  await expect(page.getByTestId("transicion-5")).toBeFocused();
  await expect(page.getByTestId("anuncio")).toHaveText("Transición 7 quitada.");

  await page.getByTestId("guardar").click();
  await expect(page.getByTestId("aviso-exito")).toBeFocused();

  await page.goto(`${detailUrl}`);
  await page.getByRole("link", { name: /Ver la versión 2/ }).click();
  await page.getByTestId("publicar").click();
  await page.getByRole("button", { name: "Publicar versión" }).click();
  await expect(page.getByTestId("aviso-publicada")).toBeVisible();
  await page.goto(detailUrl);
  await expect(page.getByTestId("version-2")).toContainText("Vigente");
  await expect(page.getByTestId("version-1")).not.toContainText("Vigente");
  await expect(page.getByTestId("nueva-version")).toBeVisible();
});
