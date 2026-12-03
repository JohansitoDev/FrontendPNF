/**
 * Lecturas de workflow para los Server Components (U14). La API sigue siendo la autoridad: cualquier
 * 401/403/404 se propaga como `ApiResult` y la vista lo traduce.
 */
import type { Schemas } from "@sigap/api-client";

import { getApi, safeCall, safeCallWithEtag, type ApiResult } from "./api";
import { etagForVersion } from "./forms";
import { listRoles, type Paged, type RoleOut } from "./iam-data";

export type DefinitionOut = Schemas["DefinitionOut"];
export type DefinitionDetailOut = Schemas["DefinitionDetailOut"];
export type VersionSummary = Schemas["VersionSummary"];
export type VersionDetailOut = Schemas["VersionDetailOut"];

export async function listDefinitions(query: { limit: number; cursor?: string; q?: string; status?: "active" | "inactive" }): Promise<ApiResult<Paged<DefinitionOut>>> {
  const api = await getApi();
  const result = await safeCall(() => api.GET("/api/v1/workflow/definitions", { params: { query } }));
  return result.ok ? { ok: true, data: { items: result.data.items, nextCursor: result.data.next_cursor ?? null } } : result;
}

export async function getDefinition(id: string): Promise<ApiResult<DefinitionDetailOut>> {
  const api = await getApi();
  return safeCall(() => api.GET("/api/v1/workflow/definitions/{definition_id}", { params: { path: { definition_id: id } } }));
}

export async function getVersion(definitionId: string, versionId: string): Promise<ApiResult<{ version: VersionDetailOut; etag: string }>> {
  const api = await getApi();
  const result = await safeCallWithEtag(() =>
    api.GET("/api/v1/workflow/definitions/{definition_id}/versions/{version_id}", { params: { path: { definition_id: definitionId, version_id: versionId } } }),
  );
  if (!result.ok) return result;
  return { ok: true, data: { version: result.data, etag: result.etag ?? etagForVersion(result.data.version) } };
}

/** Todos los roles de la institución (activos e inactivos), hasta 5 páginas de 100. Requiere `identity.role.read`. */
export async function listAllRoles(): Promise<ApiResult<RoleOut[]>> {
  const all: RoleOut[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 5; page += 1) {
    const result = await listRoles({ limit: 100, ...(cursor ? { cursor } : {}) });
    if (!result.ok) return result;
    all.push(...result.data.items);
    if (!result.data.nextCursor) break;
    cursor = result.data.nextCursor;
  }
  return { ok: true, data: all };
}

export function roleLabel(role: { code: string; name: string }): string {
  return `${role.code} · ${role.name}`;
}
