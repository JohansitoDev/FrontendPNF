/**
 * Cifrado de la sesión del BFF (ADR 0011): AES-256-GCM con `node:crypto`.
 *
 * - IV (nonce) aleatorio de 12 bytes por cifrado; etiqueta GCM de 16 bytes al final del texto cifrado.
 * - AAD: identificador de la sesión (o una etiqueta fija para la cookie de login), de modo que un
 *   texto cifrado no sirva en otra fila.
 * - `keyVersion` identifica la clave; las anteriores permiten descifrar durante una rotación.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

import type { KeyEntry } from "./config";

const ALGORITHM = "aes-256-gcm";
const NONCE_BYTES = 12;
const TAG_BYTES = 16;
const SESSION_TOKEN_BYTES = 32;

export interface Keyring {
  current: KeyEntry;
  previous: KeyEntry[];
}

export interface Sealed {
  ciphertext: Buffer;
  nonce: Buffer;
  keyVersion: number;
}

export class DecryptionError extends Error {
  constructor(message = "No se pudo descifrar") {
    super(message);
    this.name = "DecryptionError";
  }
}

/** Token aleatorio de la cookie (256 bits, base64url). Nunca se guarda en claro. */
export function generateSessionToken(): string {
  return randomBytes(SESSION_TOKEN_BYTES).toString("base64url");
}

/** Identificador de la sesión en la base de datos: SHA-256 del token de la cookie. */
export function hashSessionToken(token: string): Buffer {
  return createHash("sha256").update(token, "utf8").digest();
}

export function seal(plaintext: Uint8Array | string, aad: Uint8Array, keyring: Keyring): Sealed {
  const nonce = randomBytes(NONCE_BYTES);
  const cipher = createCipheriv(ALGORITHM, keyring.current.key, nonce, { authTagLength: TAG_BYTES });
  cipher.setAAD(aad);
  const body = typeof plaintext === "string" ? Buffer.from(plaintext, "utf8") : Buffer.from(plaintext);
  const encrypted = Buffer.concat([cipher.update(body), cipher.final()]);
  return {
    ciphertext: Buffer.concat([encrypted, cipher.getAuthTag()]),
    nonce,
    keyVersion: keyring.current.version,
  };
}

export function open(sealed: Sealed, aad: Uint8Array, keyring: Keyring): Buffer {
  const entry = [keyring.current, ...keyring.previous].find((k) => k.version === sealed.keyVersion);
  if (!entry) throw new DecryptionError("Versión de clave desconocida");
  if (sealed.nonce.length !== NONCE_BYTES || sealed.ciphertext.length < TAG_BYTES) {
    throw new DecryptionError();
  }
  const tag = sealed.ciphertext.subarray(sealed.ciphertext.length - TAG_BYTES);
  const body = sealed.ciphertext.subarray(0, sealed.ciphertext.length - TAG_BYTES);
  try {
    const decipher = createDecipheriv(ALGORITHM, entry.key, sealed.nonce, { authTagLength: TAG_BYTES });
    decipher.setAAD(aad);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(body), decipher.final()]);
  } catch {
    throw new DecryptionError();
  }
}

/** Serializa un valor sellado para una cookie: `v<versión>.<nonce>.<texto cifrado>` (base64url). */
export function sealedToCookie(sealed: Sealed): string {
  return `v${sealed.keyVersion}.${sealed.nonce.toString("base64url")}.${sealed.ciphertext.toString("base64url")}`;
}

export function sealedFromCookie(value: string): Sealed {
  const match = /^v(\d{1,5})\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/.exec(value);
  if (!match) throw new DecryptionError();
  return {
    keyVersion: Number(match[1]),
    nonce: Buffer.from(match[2] as string, "base64url"),
    ciphertext: Buffer.from(match[3] as string, "base64url"),
  };
}
