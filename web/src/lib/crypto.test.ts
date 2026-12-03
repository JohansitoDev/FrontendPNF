import { randomBytes } from "node:crypto";

import { describe, expect, it } from "vitest";

import {
  DecryptionError,
  generateSessionToken,
  hashSessionToken,
  open,
  seal,
  sealedFromCookie,
  sealedToCookie,
  type Keyring,
} from "./crypto";

const keyring: Keyring = { current: { version: 2, key: randomBytes(32) }, previous: [{ version: 1, key: randomBytes(32) }] };
const aad = hashSessionToken("sesion-sintetica");

describe("cifrado de sesión AES-256-GCM", () => {
  it("cifra y descifra (ida y vuelta) con nonce de 12 bytes y la versión de clave actual", () => {
    const sealed = seal('{"accessToken":"a"}', aad, keyring);
    expect(sealed.nonce).toHaveLength(12);
    expect(sealed.keyVersion).toBe(2);
    expect(sealed.ciphertext.length).toBe('{"accessToken":"a"}'.length + 16);
    expect(open(sealed, aad, keyring).toString("utf8")).toBe('{"accessToken":"a"}');
  });

  it("usa un nonce distinto en cada cifrado", () => {
    const a = seal("x", aad, keyring);
    const b = seal("x", aad, keyring);
    expect(a.nonce.equals(b.nonce)).toBe(false);
    expect(a.ciphertext.equals(b.ciphertext)).toBe(false);
  });

  it("falla con un AAD incorrecto (el texto cifrado no sirve en otra sesión)", () => {
    const sealed = seal("secreto", aad, keyring);
    expect(() => open(sealed, hashSessionToken("otra-sesion"), keyring)).toThrow(DecryptionError);
  });

  it("falla si se manipula el texto cifrado, la etiqueta o el nonce", () => {
    const sealed = seal("secreto", aad, keyring);
    const flipped = Buffer.from(sealed.ciphertext);
    flipped[0] = (flipped[0] ?? 0) ^ 0xff;
    expect(() => open({ ...sealed, ciphertext: flipped }, aad, keyring)).toThrow(DecryptionError);

    const badTag = Buffer.from(sealed.ciphertext);
    badTag[badTag.length - 1] = (badTag[badTag.length - 1] ?? 0) ^ 0x01;
    expect(() => open({ ...sealed, ciphertext: badTag }, aad, keyring)).toThrow(DecryptionError);

    const badNonce = Buffer.from(sealed.nonce);
    badNonce[0] = (badNonce[0] ?? 0) ^ 0x01;
    expect(() => open({ ...sealed, nonce: badNonce }, aad, keyring)).toThrow(DecryptionError);
  });

  it("rechaza nonce de longitud incorrecta, texto cifrado truncado y versión de clave desconocida", () => {
    const sealed = seal("secreto", aad, keyring);
    expect(() => open({ ...sealed, nonce: Buffer.alloc(8) }, aad, keyring)).toThrow(DecryptionError);
    expect(() => open({ ...sealed, ciphertext: Buffer.alloc(4) }, aad, keyring)).toThrow(DecryptionError);
    expect(() => open({ ...sealed, keyVersion: 9 }, aad, keyring)).toThrow(DecryptionError);
  });

  it("falla con otra clave", () => {
    const sealed = seal("secreto", aad, keyring);
    const other: Keyring = { current: { version: 2, key: randomBytes(32) }, previous: [] };
    expect(() => open(sealed, aad, other)).toThrow(DecryptionError);
  });

  it("permite rotar la clave: lo cifrado con la versión anterior sigue abriéndose", () => {
    const old: Keyring = { current: keyring.previous[0]!, previous: [] };
    const sealed = seal("viejo", aad, old);
    expect(sealed.keyVersion).toBe(1);
    expect(open(sealed, aad, keyring).toString("utf8")).toBe("viejo");
    // Y lo nuevo se cifra con la versión actual.
    expect(seal("nuevo", aad, keyring).keyVersion).toBe(2);
  });

  it("serializa y recupera el valor sellado de una cookie", () => {
    const sealed = seal("cookie", aad, keyring);
    const restored = sealedFromCookie(sealedToCookie(sealed));
    expect(restored.keyVersion).toBe(sealed.keyVersion);
    expect(open(restored, aad, keyring).toString("utf8")).toBe("cookie");
    expect(() => sealedFromCookie("basura")).toThrow(DecryptionError);
    expect(() => sealedFromCookie("v1.a b.c")).toThrow(DecryptionError);
  });
});

describe("identificador de sesión", () => {
  it("el id es el SHA-256 del token (32 bytes) y es determinista", () => {
    const hash = hashSessionToken("token-sintetico");
    expect(hash).toHaveLength(32);
    expect(hashSessionToken("token-sintetico").equals(hash)).toBe(true);
    expect(hashSessionToken("otro").equals(hash)).toBe(false);
  });

  it("coincide con el SHA-256 conocido de una entrada de referencia", () => {
    // SHA-256("abc")
    expect(hashSessionToken("abc").toString("hex")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  it("el token de la cookie es aleatorio de 256 bits en base64url y distinto del id guardado", () => {
    const token = generateSessionToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(generateSessionToken()).not.toBe(token);
    expect(hashSessionToken(token).toString("base64url")).not.toBe(token);
  });
});
