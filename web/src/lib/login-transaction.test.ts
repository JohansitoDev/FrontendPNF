import { randomBytes } from "node:crypto";

import { describe, expect, it } from "vitest";

import { open, seal, sealedToCookie, type Keyring } from "./crypto";
import { openLoginTransaction, sealLoginTransaction } from "./login-transaction";
import type { LoginTransaction } from "./oidc";

const keyring: Keyring = { current: { version: 1, key: randomBytes(32) }, previous: [] };
const tx: LoginTransaction = {
  state: "estado-sintetico",
  nonce: "nonce-sintetico",
  codeVerifier: "verificador-sintetico",
  returnTo: "/bandeja",
  expiresAt: 2_000_000_000,
};

describe("transacción de login en cookie cifrada", () => {
  it("ida y vuelta", () => {
    const cookie = sealLoginTransaction(tx, keyring);
    expect(cookie).not.toContain("verificador-sintetico");
    expect(openLoginTransaction(cookie, keyring, 1_900_000_000)).toEqual(tx);
  });

  it("rechaza una transacción vencida, manipulada o de otra clave", () => {
    const cookie = sealLoginTransaction(tx, keyring);
    expect(openLoginTransaction(cookie, keyring, 2_000_000_001)).toBeNull();
    expect(openLoginTransaction(cookie.slice(0, -2) + "AA", keyring, 1)).toBeNull();
    expect(openLoginTransaction(cookie, { current: { version: 1, key: randomBytes(32) }, previous: [] }, 1)).toBeNull();
    expect(openLoginTransaction("basura", keyring, 1)).toBeNull();
  });

  it("no acepta una cookie de sesión como transacción (AAD distinto)", () => {
    const sessionLike = sealedToCookie(seal(JSON.stringify(tx), Buffer.alloc(32), keyring));
    expect(openLoginTransaction(sessionLike, keyring, 1)).toBeNull();
    expect(() => open({ ...seal("x", Buffer.alloc(32), keyring) }, Buffer.from("otro"), keyring)).toThrow();
  });

  it("rechaza un JSON con campos de tipo incorrecto", () => {
    const bad = sealLoginTransaction({ ...tx, expiresAt: "mañana" as unknown as number }, keyring);
    expect(openLoginTransaction(bad, keyring, 1)).toBeNull();
  });
});
