/** Lecturas de la configuración para los Server Components (fase 02, U1). La API es la autoridad. */
import { getApi, safeCall, safeCallWithEtag, type ApiResult } from "./api";
import type { DocumentPolicy } from "./documents";
import type { SettingsResource } from "./settings";

export interface SettingsRecord {
  id: string;
  version: number;
  status?: string;
  [key: string]: unknown;
}

export interface SettingsPage {
  items: SettingsRecord[];
  nextCursor: string | null;
}

export interface RoundingPolicy {
  id: string;
  mode: string;
  apply_at: string;
  version: number;
  updated_at: string;
}

const PAGE_SIZE = 100;

/** Listado (hasta 100: la configuración es pequeña; `nextCursor` avisa si hay más). */
export async function listSettings(resource: SettingsResource): Promise<ApiResult<SettingsPage>> {
  const api = await getApi();
  const query = { limit: PAGE_SIZE };
  const call = () => {
    switch (resource.slug) {
      case "formatos-de-codigo":
        return api.GET("/api/v1/settings/code-formats", { params: { query } });
      case "monedas":
        return api.GET("/api/v1/settings/currencies", { params: { query } });
      case "impuestos":
        return api.GET("/api/v1/settings/tax-rates", { params: { query } });
    }
  };
  const result = await safeCall(async () => (await call()) as { data?: unknown; error?: unknown; response: Response });
  if (!result.ok) return result;
  const page = result.data as { items: SettingsRecord[]; next_cursor?: string | null };
  return { ok: true, data: { items: page.items, nextCursor: page.next_cursor ?? null } };
}

/** Política de redondeo; `data: null` si la institución aún no la configuró (404 esperado). */
export async function getRoundingPolicy(): Promise<ApiResult<{ policy: RoundingPolicy | null; etag: string }>> {
  const api = await getApi();
  const result = await safeCallWithEtag(() => api.GET("/api/v1/settings/rounding"));
  if (result.ok) return { ok: true, data: { policy: result.data as RoundingPolicy, etag: result.etag ?? `"${(result.data as RoundingPolicy).version}"` } };
  if (result.problem.status === 404 && result.problem.type === "/problems/rounding-not-configured") {
    return { ok: true, data: { policy: null, etag: '"0"' } };
  }
  return result;
}

/** Política de documentos; `policy: null` si la institución aún no la configuró (404 esperado). */
export async function getDocumentPolicy(): Promise<ApiResult<{ policy: DocumentPolicy | null; etag: string }>> {
  const api = await getApi();
  const result = await safeCallWithEtag(() => api.GET("/api/v1/documents/policy"));
  if (result.ok) {
    const policy = result.data as DocumentPolicy;
    return { ok: true, data: { policy, etag: result.etag ?? `"${policy.version ?? 1}"` } };
  }
  if (result.problem.status === 404 && result.problem.type === "/problems/document-policy-not-configured") {
    return { ok: true, data: { policy: null, etag: '"0"' } };
  }
  return result;
}
