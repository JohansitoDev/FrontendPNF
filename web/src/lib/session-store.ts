/**
 * Almacén de sesiones server-side en PostgreSQL (`bff.sessions`, ADR 0011).
 *
 * - `id` = SHA-256 del token de la cookie; el token nunca se guarda.
 * - Los tokens OIDC se guardan cifrados (AES-256-GCM, AAD = id de la sesión).
 * - Conecta con el rol `sigap_bff`, que solo tiene DML sobre `bff.sessions`.
 */
import postgres from "postgres";

import { getConfig } from "./config";
import { DecryptionError, generateSessionToken, hashSessionToken, open, seal } from "./crypto";
import type { StoredTokens } from "./oidc";
import { isDefinitiveRefreshFailure } from "./refresh-error";

type Sql = ReturnType<typeof postgres>;

const globalState = globalThis as unknown as { __sigapBffSql?: Sql };

export function getSql(): Sql {
  if (!globalState.__sigapBffSql) {
    globalState.__sigapBffSql = postgres(getConfig().databaseUrl, {
      max: 5,
      idle_timeout: 20,
      connect_timeout: 10,
      onnotice: () => undefined,
    });
  }
  return globalState.__sigapBffSql;
}

export interface SessionRecord {
  id: Buffer;
  userSub: string;
  tokens: StoredTokens;
}

interface Row {
  user_sub: string;
  tokens_ciphertext: Buffer;
  nonce: Buffer;
  key_version: number;
}

const TOUCH_INTERVAL_SECONDS = 60;
const PURGE_MIN_INTERVAL_MS = 10 * 60 * 1000;
let lastPurge = 0;

function decodeTokens(row: Row, id: Buffer): StoredTokens {
  const plaintext = open(
    { ciphertext: row.tokens_ciphertext, nonce: row.nonce, keyVersion: row.key_version },
    id,
    getConfig().keys,
  );
  return JSON.parse(plaintext.toString("utf8")) as StoredTokens;
}

function encodeTokens(tokens: StoredTokens, id: Buffer) {
  return seal(JSON.stringify(tokens), id, getConfig().keys);
}

/** Crea una sesión y devuelve el token de la cookie (único dato que ve el navegador). */
export async function createSession(
  userSub: string,
  tokens: StoredTokens,
  userAgentHash?: Buffer,
): Promise<string> {
  const config = getConfig();
  const token = generateSessionToken();
  const id = hashSessionToken(token);
  const sealed = encodeTokens(tokens, id);
  const sql = getSql();
  await sql`
    insert into bff.sessions
      (id, user_sub, tokens_ciphertext, nonce, key_version, idle_expires_at, absolute_expires_at, user_agent_hash)
    values
      (${id}, ${userSub}, ${sealed.ciphertext}, ${sealed.nonce}, ${sealed.keyVersion},
       least(now() + make_interval(mins => ${config.sessionIdleMinutes}::int),
             now() + make_interval(hours => ${config.sessionAbsoluteHours}::int)),
       now() + make_interval(hours => ${config.sessionAbsoluteHours}::int),
       ${userAgentHash ?? null})
  `;
  return token;
}

/** Devuelve la sesión vigente (sin revocar ni vencida) o null. Renueva la inactividad. */
export async function findSession(token: string): Promise<SessionRecord | null> {
  const id = hashSessionToken(token);
  const sql = getSql();
  const rows = await sql<Row[]>`
    select user_sub, tokens_ciphertext, nonce, key_version
    from bff.sessions
    where id = ${id} and revoked_at is null
      and idle_expires_at > now() and absolute_expires_at > now()
  `;
  const row = rows[0];
  if (!row) return null;
  let tokens: StoredTokens;
  try {
    tokens = decodeTokens(row, id);
  } catch (error) {
    if (error instanceof DecryptionError || error instanceof SyntaxError) {
      await deleteSessionById(id); // fila ilegible: se descarta
      return null;
    }
    throw error;
  }
  await touchSession(id);
  return { id, userSub: row.user_sub, tokens };
}

async function touchSession(id: Buffer): Promise<void> {
  const config = getConfig();
  await getSql()`
    update bff.sessions
    set last_seen_at = now(),
        idle_expires_at = least(now() + make_interval(mins => ${config.sessionIdleMinutes}::int), absolute_expires_at)
    where id = ${id} and last_seen_at < now() - make_interval(secs => ${TOUCH_INTERVAL_SECONDS}::int)
  `;
}

export async function deleteSessionById(id: Buffer): Promise<void> {
  await getSql()`delete from bff.sessions where id = ${id}`;
}

export async function deleteSession(token: string): Promise<void> {
  await deleteSessionById(hashSessionToken(token));
}

export type RefreshOutcome =
  | { ok: true; tokens: StoredTokens }
  | { ok: false; transient?: false }
  /** El proveedor no respondió (red o 5xx): la sesión se conserva. */
  | { ok: false; transient: true };

/**
 * Renueva los tokens bajo bloqueo de fila (`FOR UPDATE`): con rotación del refresh token, dos
 * peticiones concurrentes no pueden consumir el mismo token. Si tras esperar el bloqueo los tokens
 * ya no necesitan renovación (otro proceso los renovó), se devuelven tal cual.
 * Si el proveedor rechaza la renovación (`invalid_grant` o 4xx) la sesión se elimina (cierre forzado).
 * Ante un error de red o un 5xx se conserva y se devuelve `transient` (el llamador responde 503).
 * La llamada al proveedor ocurre DENTRO de la transacción con la fila bloqueada (ADR 0011).
 */
export async function refreshWithLock(
  id: Buffer,
  needsRefresh: (tokens: StoredTokens) => boolean,
  refresh: (tokens: StoredTokens) => Promise<StoredTokens>,
): Promise<RefreshOutcome> {
  return getSql().begin(async (tx): Promise<RefreshOutcome> => {
    const rows = await tx<Row[]>`
      select user_sub, tokens_ciphertext, nonce, key_version
      from bff.sessions
      where id = ${id} and revoked_at is null
        and idle_expires_at > now() and absolute_expires_at > now()
      for update
    `;
    const row = rows[0];
    if (!row) return { ok: false };
    let current: StoredTokens;
    try {
      current = decodeTokens(row, id);
    } catch {
      await tx`delete from bff.sessions where id = ${id}`;
      return { ok: false };
    }
    if (!needsRefresh(current)) return { ok: true, tokens: current };
    let fresh: StoredTokens;
    try {
      fresh = await refresh(current);
    } catch (error) {
      if (!isDefinitiveRefreshFailure(error)) return { ok: false, transient: true };
      await tx`delete from bff.sessions where id = ${id}`;
      return { ok: false };
    }
    const sealed = encodeTokens(fresh, id);
    await tx`
      update bff.sessions
      set tokens_ciphertext = ${sealed.ciphertext}, nonce = ${sealed.nonce}, key_version = ${sealed.keyVersion}
      where id = ${id}
    `;
    return { ok: true, tokens: fresh };
  });
}

/**
 * Purga oportunista de sesiones vencidas o revocadas hace más de un día. Se invoca al iniciar
 * sesión y como mucho una vez cada 10 minutos por proceso. No lanza: la purga es mantenimiento.
 */
export async function purgeExpiredSessions(force = false): Promise<number> {
  const now = Date.now();
  if (!force && now - lastPurge < PURGE_MIN_INTERVAL_MS) return 0;
  lastPurge = now;
  try {
    const rows = await getSql()`
      delete from bff.sessions
      where absolute_expires_at < now() or idle_expires_at < now()
         or revoked_at < now() - interval '1 day'
      returning 1
    `;
    return rows.length;
  } catch {
    return 0;
  }
}
