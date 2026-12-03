/**
 * Preparación del E2E (tras arrancar la API y el web):
 * 1. Cada usuario sintético inicia sesión una vez por el flujo real, de modo que la API lo provisiona (JIT).
 * 2. Se obtiene su `sub` de la API administrativa de Keycloak (credenciales de bootstrap del entorno).
 * 3. `grant-role --subject` asigna el rol E2E-ADMIN al administrador (bootstrap fuera de banda).
 * 4. La semilla sintética crea sedes, empleados y dos trámites de workflow.
 * El usuario sin roles (`usuario.dev`) queda sin ningún rol a propósito.
 */
import fs from "node:fs";
import path from "node:path";

import { chromium, type FullConfig } from "@playwright/test";

import { runApi, keycloakSubject } from "./api-cli";
import { ADMIN, ADMIN_STATE, login, PLAIN_USER } from "./helpers";

export default async function globalSetup(config: FullConfig): Promise<void> {
  const baseURL = config.projects[0]?.use.baseURL;
  const browser = await chromium.launch();
  try {
    for (const user of [ADMIN, PLAIN_USER]) {
      const context = await browser.newContext({ baseURL });
      const page = await context.newPage();
      await login(page, user.email);
      // El administrador deja su sesión guardada: los specs de UI la reutilizan sin repetir el login.
      if (user === ADMIN) {
        fs.mkdirSync(path.dirname(ADMIN_STATE), { recursive: true });
        await context.storageState({ path: ADMIN_STATE });
      }
      await context.close();
    }
  } finally {
    await browser.close();
  }

  const subject = await keycloakSubject(ADMIN.email);
  runApi([
    "-m",
    "app.cli",
    "grant-role",
    "--subject",
    subject,
    "--role-code",
    "E2E-ADMIN",
    "--scope",
    "institution",
    "--institution-code",
    "E2E",
  ]);
  runApi(["-m", "tests.e2e_seed"]);
}
