/**
 * Configuración del BFF a partir de variables de entorno (ADR 0011).
 *
 * `parseConfig` es pura (recibe el entorno) y lanza `ConfigError` con TODOS los problemas
 * encontrados, sin incluir valores de secretos. `getConfig` memoiza la lectura de `process.env`.
 */

export class ConfigError extends Error {
  constructor(readonly problems: string[]) {
    super(`Configuración del BFF no válida: ${problems.join("; ")}`);
    this.name = "ConfigError";
  }
}

export interface KeyEntry {
  version: number;
  key: Buffer;
}

export interface BffConfig {
  webBaseUrl: URL;
  oidcIssuerUrl: URL;
  oidcClientId: string;
  oidcClientSecret: string;
  databaseUrl: string;
  keys: { current: KeyEntry; previous: KeyEntry[] };
  sessionIdleMinutes: number;
  sessionAbsoluteHours: number;
  apiBaseUrl: URL;
  /** Tope de bytes de una subida de documentos por el proxy (ADR 0014); ≤ tope duro. */
  uploadMaxBytes: number;
  /** Tope de bytes de una descarga de documentos por el proxy (ADR 0014); ≤ tope duro. */
  downloadMaxBytes: number;
  /** Cookie con prefijo `__Host-` y atributo Secure (siempre salvo desarrollo por http no local). */
  cookieSecure: boolean;
  production: boolean;
}

type Env = Record<string, string | undefined>;

const REQUIRED_CONFIG_KEYS = [
  "WEB_BASE_URL",
  "OIDC_ISSUER_URL",
  "API_BASE_URL",
  "BFF_DATABASE_URL",
  "OIDC_CLIENT_ID",
  "OIDC_CLIENT_SECRET",
  "BFF_SESSION_ENCRYPTION_KEY",
] as const;

const DEFAULT_IDLE_MINUTES = 30;
const DEFAULT_ABSOLUTE_HOURS = 8;
/** Tope duro técnico de documentos (100 MiB); la política de la institución fija el real en la API. */
export const HARD_UPLOAD_MAX_BYTES = 104_857_600;
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function isPreviewMode(env: Env = process.env): boolean {
  return env.NODE_ENV === "development" && REQUIRED_CONFIG_KEYS.every((name) => !env[name]);
}

function parseUrl(
  name: string,
  value: string | undefined,
  problems: string[],
  schemes: readonly string[],
): URL | undefined {
  if (!value) {
    problems.push(`${name} es obligatoria`);
    return undefined;
  }
  try {
    const url = new URL(value);
    if (!schemes.includes(url.protocol)) {
      problems.push(`${name} debe usar ${schemes.join(" o ")}`);
      return undefined;
    }
    return url;
  } catch {
    problems.push(`${name} no es una URL válida`);
    return undefined;
  }
}

function parsePositiveInt(
  name: string,
  value: string | undefined,
  fallback: number,
  max: number,
  problems: string[],
): number {
  if (value === undefined || value === "") return fallback;
  if (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > max) {
    problems.push(`${name} debe ser un entero entre 1 y ${max}`);
    return fallback;
  }
  return Number(value);
}

/** Clave AES-256: 32 bytes en base64 (estándar o URL-safe). */
export function parseKey(name: string, value: string | undefined, problems: string[]): Buffer | undefined {
  if (!value) {
    problems.push(`${name} es obligatoria`);
    return undefined;
  }
  if (!/^[A-Za-z0-9+/_-]+={0,2}$/.test(value)) {
    problems.push(`${name} debe estar en base64`);
    return undefined;
  }
  const key = Buffer.from(value.replace(/-/g, "+").replace(/_/g, "/"), "base64");
  if (key.length !== 32) {
    problems.push(`${name} debe decodificar a exactamente 32 bytes`);
    return undefined;
  }
  return key;
}

function parsePreviousKeys(value: string | undefined, current: number, problems: string[]): KeyEntry[] {
  if (!value) return [];
  const entries: KeyEntry[] = [];
  for (const part of value.split(",")) {
    const [versionText, material] = part.trim().split(":");
    const version = Number(versionText);
    if (!versionText || !/^\d+$/.test(versionText) || version < 1 || version > 32767 || !material) {
      problems.push("BFF_SESSION_PREVIOUS_KEYS debe tener el formato version:clave[,version:clave]");
      continue;
    }
    if (version === current || entries.some((e) => e.version === version)) {
      problems.push("BFF_SESSION_PREVIOUS_KEYS repite una versión de clave");
      continue;
    }
    const key = parseKey(`BFF_SESSION_PREVIOUS_KEYS[${version}]`, material, problems);
    if (key) entries.push({ version, key });
  }
  return entries;
}

export function parseConfig(env: Env): BffConfig {
  const problems: string[] = [];
  const production = env.NODE_ENV === "production" && env.SIGAP_ENV !== "development";

  const webBaseUrl = parseUrl("WEB_BASE_URL", env.WEB_BASE_URL, problems, ["http:", "https:"]);
  const issuer = parseUrl("OIDC_ISSUER_URL", env.OIDC_ISSUER_URL, problems, ["http:", "https:"]);
  const apiBaseUrl = parseUrl("API_BASE_URL", env.API_BASE_URL, problems, ["http:", "https:"]);
  const databaseUrl = parseUrl("BFF_DATABASE_URL", env.BFF_DATABASE_URL, problems, [
    "postgres:",
    "postgresql:",
  ]);

  const clientId = env.OIDC_CLIENT_ID?.trim();
  if (!clientId) problems.push("OIDC_CLIENT_ID es obligatoria");
  const clientSecret = env.OIDC_CLIENT_SECRET;
  if (!clientSecret) problems.push("OIDC_CLIENT_SECRET es obligatoria");

  const currentKey = parseKey("BFF_SESSION_ENCRYPTION_KEY", env.BFF_SESSION_ENCRYPTION_KEY, problems);
  const keyVersion = parsePositiveInt(
    "BFF_SESSION_KEY_VERSION",
    env.BFF_SESSION_KEY_VERSION,
    1,
    32767,
    problems,
  );
  const previous = parsePreviousKeys(env.BFF_SESSION_PREVIOUS_KEYS, keyVersion, problems);

  const idle = parsePositiveInt(
    "BFF_SESSION_IDLE_MINUTES",
    env.BFF_SESSION_IDLE_MINUTES,
    DEFAULT_IDLE_MINUTES,
    1440,
    problems,
  );
  const absolute = parsePositiveInt(
    "BFF_SESSION_ABSOLUTE_HOURS",
    env.BFF_SESSION_ABSOLUTE_HOURS,
    DEFAULT_ABSOLUTE_HOURS,
    168,
    problems,
  );
  const uploadMaxBytes = parsePositiveInt(
    "BFF_UPLOAD_MAX_BYTES",
    env.BFF_UPLOAD_MAX_BYTES,
    HARD_UPLOAD_MAX_BYTES,
    HARD_UPLOAD_MAX_BYTES,
    problems,
  );
  const downloadMaxBytes = parsePositiveInt(
    "BFF_DOWNLOAD_MAX_BYTES",
    env.BFF_DOWNLOAD_MAX_BYTES,
    HARD_UPLOAD_MAX_BYTES,
    HARD_UPLOAD_MAX_BYTES,
    problems,
  );
  if (idle > absolute * 60) {
    problems.push("BFF_SESSION_IDLE_MINUTES no puede superar BFF_SESSION_ABSOLUTE_HOURS");
  }

  let cookieSecure = true;
  if (webBaseUrl) {
    if (webBaseUrl.pathname !== "/" || webBaseUrl.search || webBaseUrl.hash) {
      problems.push("WEB_BASE_URL debe ser solo el origen (sin ruta)");
    }
    const local = LOCAL_HOSTS.has(webBaseUrl.hostname);
    cookieSecure = webBaseUrl.protocol === "https:" || local;
    if (production && webBaseUrl.protocol !== "https:" && !local) {
      problems.push("WEB_BASE_URL debe usar https en producción");
    }
    if (!cookieSecure && production) problems.push("La cookie de sesión requiere un origen seguro");
  }
  if (production && issuer && issuer.protocol !== "https:" && !LOCAL_HOSTS.has(issuer.hostname)) {
    problems.push("OIDC_ISSUER_URL debe usar https en producción");
  }

  if (problems.length > 0 || !webBaseUrl || !issuer || !apiBaseUrl || !databaseUrl || !currentKey) {
    throw new ConfigError(problems);
  }
  return {
    webBaseUrl,
    oidcIssuerUrl: issuer,
    oidcClientId: clientId as string,
    oidcClientSecret: clientSecret as string,
    databaseUrl: databaseUrl.toString(),
    keys: { current: { version: keyVersion, key: currentKey }, previous },
    sessionIdleMinutes: idle,
    sessionAbsoluteHours: absolute,
    apiBaseUrl,
    uploadMaxBytes,
    downloadMaxBytes,
    cookieSecure,
    production,
  };
}

let cached: BffConfig | undefined;

export function getConfig(): BffConfig {
  cached ??= parseConfig(process.env);
  return cached;
}

/** Solo para pruebas. */
export function resetConfigForTests(): void {
  cached = undefined;
}
