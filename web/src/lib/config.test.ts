import { randomBytes } from "node:crypto";

import { describe, expect, it } from "vitest";

import { ConfigError, HARD_UPLOAD_MAX_BYTES, isPreviewMode, parseConfig } from "./config";

const key = randomBytes(32).toString("base64");

function validEnv(): Record<string, string> {
  return {
    NODE_ENV: "development",
    WEB_BASE_URL: "http://localhost:3000",
    OIDC_ISSUER_URL: "http://localhost:18080/realms/sigap-dev",
    OIDC_CLIENT_ID: "sigap-web",
    OIDC_CLIENT_SECRET: "secreto-sintetico",
    BFF_DATABASE_URL: "postgres://sigap_bff:clave@localhost:15432/sigap",
    BFF_SESSION_ENCRYPTION_KEY: key,
    API_BASE_URL: "http://localhost:8000",
  };
}

function problemsOf(env: Record<string, string | undefined>): string[] {
  try {
    parseConfig(env);
  } catch (error) {
    if (error instanceof ConfigError) return error.problems;
    throw error;
  }
  return [];
}

describe("validación de la configuración del BFF", () => {
  it("permite vista previa solo en desarrollo cuando no se ha configurado ninguna variable requerida", () => {
    expect(isPreviewMode({ NODE_ENV: "development" })).toBe(true);
    expect(isPreviewMode({ NODE_ENV: "development", OIDC_ISSUER_URL: "http://localhost:18080" })).toBe(false);
    expect(isPreviewMode({ NODE_ENV: "production" })).toBe(false);
  });

  it("acepta una configuración válida y aplica los valores por defecto de sesión", () => {
    const config = parseConfig(validEnv());
    expect(config.sessionIdleMinutes).toBe(30);
    expect(config.sessionAbsoluteHours).toBe(8);
    expect(config.keys.current).toMatchObject({ version: 1 });
    expect(config.keys.current.key).toHaveLength(32);
    expect(config.cookieSecure).toBe(true); // localhost admite Secure
    expect(config.webBaseUrl.origin).toBe("http://localhost:3000");
  });

  it("informa TODAS las variables que faltan, sin incluir valores", () => {
    const problems = problemsOf({});
    for (const name of [
      "WEB_BASE_URL",
      "OIDC_ISSUER_URL",
      "OIDC_CLIENT_ID",
      "OIDC_CLIENT_SECRET",
      "BFF_DATABASE_URL",
      "BFF_SESSION_ENCRYPTION_KEY",
      "API_BASE_URL",
    ]) {
      expect(problems.some((p) => p.includes(name))).toBe(true);
    }
  });

  it("no filtra el secreto ni la clave en el mensaje de error", () => {
    const env = { ...validEnv(), BFF_SESSION_ENCRYPTION_KEY: "corta", OIDC_CLIENT_SECRET: "secreto-visible" };
    expect(() => parseConfig(env)).toThrow(ConfigError);
    try {
      parseConfig(env);
    } catch (error) {
      expect((error as Error).message).not.toContain("secreto-visible");
      expect((error as Error).message).not.toContain("corta");
    }
  });

  it("exige una clave de 32 bytes en base64", () => {
    expect(problemsOf({ ...validEnv(), BFF_SESSION_ENCRYPTION_KEY: randomBytes(16).toString("base64") })).toEqual([
      "BFF_SESSION_ENCRYPTION_KEY debe decodificar a exactamente 32 bytes",
    ]);
    expect(problemsOf({ ...validEnv(), BFF_SESSION_ENCRYPTION_KEY: "no es base64!" })).toEqual([
      "BFF_SESSION_ENCRYPTION_KEY debe estar en base64",
    ]);
  });

  it("valida URLs y el esquema de la base de datos", () => {
    expect(problemsOf({ ...validEnv(), API_BASE_URL: "no-url" })).toContain("API_BASE_URL no es una URL válida");
    expect(problemsOf({ ...validEnv(), BFF_DATABASE_URL: "mysql://x@y/z" })).toContain(
      "BFF_DATABASE_URL debe usar postgres: o postgresql:",
    );
    expect(problemsOf({ ...validEnv(), WEB_BASE_URL: "http://localhost:3000/ruta" })).toContain(
      "WEB_BASE_URL debe ser solo el origen (sin ruta)",
    );
  });

  it("valida los tiempos de sesión y que la inactividad no exceda el límite absoluto", () => {
    expect(problemsOf({ ...validEnv(), BFF_SESSION_IDLE_MINUTES: "0" })).toHaveLength(1);
    expect(problemsOf({ ...validEnv(), BFF_SESSION_ABSOLUTE_HOURS: "abc" })).toHaveLength(1);
    expect(problemsOf({ ...validEnv(), BFF_SESSION_IDLE_MINUTES: "600", BFF_SESSION_ABSOLUTE_HOURS: "8" })).toContain(
      "BFF_SESSION_IDLE_MINUTES no puede superar BFF_SESSION_ABSOLUTE_HOURS",
    );
    const custom = parseConfig({ ...validEnv(), BFF_SESSION_IDLE_MINUTES: "15", BFF_SESSION_ABSOLUTE_HOURS: "4" });
    expect([custom.sessionIdleMinutes, custom.sessionAbsoluteHours]).toEqual([15, 4]);
  });

  it("en producción exige https salvo localhost", () => {
    const prod = { ...validEnv(), NODE_ENV: "production" };
    expect(problemsOf(prod)).toEqual([]); // localhost
    expect(problemsOf({ ...prod, WEB_BASE_URL: "http://sigap.example.test" })).toContain(
      "WEB_BASE_URL debe usar https en producción",
    );
    expect(problemsOf({ ...prod, WEB_BASE_URL: "https://sigap.example.test", OIDC_ISSUER_URL: "http://idp.example.test/realms/x" })).toContain(
      "OIDC_ISSUER_URL debe usar https en producción",
    );
  });

  it("en desarrollo con http no local la cookie no es Secure (nombre alternativo)", () => {
    const config = parseConfig({ ...validEnv(), WEB_BASE_URL: "http://sigap.example.test:3000" });
    expect(config.cookieSecure).toBe(false);
  });

  it("admite claves anteriores para la rotación y rechaza versiones repetidas", () => {
    const previous = randomBytes(32).toString("base64");
    const config = parseConfig({ ...validEnv(), BFF_SESSION_KEY_VERSION: "2", BFF_SESSION_PREVIOUS_KEYS: `1:${previous}` });
    expect(config.keys.current.version).toBe(2);
    expect(config.keys.previous.map((k) => k.version)).toEqual([1]);
    expect(
      problemsOf({ ...validEnv(), BFF_SESSION_KEY_VERSION: "2", BFF_SESSION_PREVIOUS_KEYS: `2:${previous}` }),
    ).toContain("BFF_SESSION_PREVIOUS_KEYS repite una versión de clave");
  });

  it("BFF_DOWNLOAD_MAX_BYTES es independiente de BFF_UPLOAD_MAX_BYTES y no puede superar el tope duro", () => {
    expect(parseConfig(validEnv()).downloadMaxBytes).toBe(HARD_UPLOAD_MAX_BYTES);
    const config = parseConfig({ ...validEnv(), BFF_UPLOAD_MAX_BYTES: "1048576", BFF_DOWNLOAD_MAX_BYTES: "2097152" });
    expect([config.uploadMaxBytes, config.downloadMaxBytes]).toEqual([1048576, 2097152]);
    expect(parseConfig({ ...validEnv(), BFF_UPLOAD_MAX_BYTES: "1048576" }).downloadMaxBytes).toBe(HARD_UPLOAD_MAX_BYTES);
    for (const bad of ["0", "-1", "abc", "1.5", String(HARD_UPLOAD_MAX_BYTES + 1)]) {
      expect(problemsOf({ ...validEnv(), BFF_DOWNLOAD_MAX_BYTES: bad }).some((p) => p.includes("BFF_DOWNLOAD_MAX_BYTES"))).toBe(true);
    }
  });

  it("BFF_UPLOAD_MAX_BYTES tiene por defecto el tope duro y no puede superarlo", () => {
    expect(parseConfig(validEnv()).uploadMaxBytes).toBe(HARD_UPLOAD_MAX_BYTES);
    expect(parseConfig({ ...validEnv(), BFF_UPLOAD_MAX_BYTES: "1048576" }).uploadMaxBytes).toBe(1048576);
    for (const bad of ["0", "-1", "abc", "1.5", String(HARD_UPLOAD_MAX_BYTES + 1)]) {
      expect(problemsOf({ ...validEnv(), BFF_UPLOAD_MAX_BYTES: bad }).some((p) => p.includes("BFF_UPLOAD_MAX_BYTES"))).toBe(true);
    }
  });
});
