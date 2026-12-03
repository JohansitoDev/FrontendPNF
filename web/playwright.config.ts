import { defineConfig, devices } from "@playwright/test";

/**
 * E2E contra el stack real local (PostgreSQL + Keycloak en contenedores, API con uvicorn y el web con
 * `next start`). No se ejecuta suelto: `web/e2e/run-local.sh` prepara el entorno (variables, base de
 * datos migrada, institución y rol) y limpia al terminar. Playwright arranca y detiene la API y el web.
 */
const webPort = process.env.E2E_WEB_PORT ?? "3000";
const apiPort = process.env.E2E_API_PORT ?? "18000";

export default defineConfig({
  testDir: "./e2e",
  testMatch: /.*\.spec\.ts/,
  globalSetup: "./e2e/global-setup.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: `http://localhost:${webPort}`,
    trace: "retain-on-failure",
    locale: "es-DO",
    timezoneId: "America/Santo_Domingo",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: `uv run uvicorn app.main:app --host 127.0.0.1 --port ${apiPort}`,
      cwd: "../api",
      url: `http://127.0.0.1:${apiPort}/health`,
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      command: `pnpm exec next start --port ${webPort}`,
      url: `http://localhost:${webPort}/sesion-cerrada`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: { NEXT_TELEMETRY_DISABLED: "1" },
    },
  ],
});
