/**
 * Utilidades E2E que usan el CLI de la API (`uv run python -m app.cli ...`) y la API administrativa de
 * Keycloak. Solo para preparar datos de prueba sintéticos (bootstrap fuera de banda).
 */
import { spawnSync } from "node:child_process";
import path from "node:path";

function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Falta la variable ${name} (use web/e2e/run-local.sh)`);
  return value;
}

export async function keycloakSubject(email: string): Promise<string> {
  const base = new URL(env("OIDC_ISSUER_URL")).origin;
  const tokenResponse = await fetch(`${base}/realms/master/protocol/openid-connect/token`, {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "password",
      client_id: "admin-cli",
      username: env("KC_BOOTSTRAP_ADMIN_USERNAME"),
      password: env("KC_BOOTSTRAP_ADMIN_PASSWORD"),
    }),
  });
  if (!tokenResponse.ok) throw new Error("No se pudo autenticar el administrador de Keycloak");
  const { access_token: token } = (await tokenResponse.json()) as { access_token: string };
  const users = await fetch(`${base}/admin/realms/sigap-dev/users?${new URLSearchParams({ username: email, exact: "true" })}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const list = (await users.json()) as Array<{ id: string }>;
  const id = list[0]?.id;
  if (!id) throw new Error(`Usuario no encontrado en Keycloak: ${email}`);
  return id;
}

export function runApi(args: string[]): void {
  const result = spawnSync("uv", ["run", "python", ...args], {
    cwd: path.resolve(__dirname, "../../api"),
    env: process.env,
    encoding: "utf8",
  });
  if (result.status !== 0) {
    throw new Error(`Falló uv run python ${args.join(" ")}\n${result.stdout}\n${result.stderr}`);
  }
}

/** Asigna un rol (ya creado por el CLI) a un usuario sintético con alcance institucional. */
export async function grantRole(email: string, roleCode: string): Promise<void> {
  runApi([
    "-m",
    "app.cli",
    "grant-role",
    "--subject",
    await keycloakSubject(email),
    "--role-code",
    roleCode,
    "--scope",
    "institution",
    "--institution-code",
    "E2E",
  ]);
}
