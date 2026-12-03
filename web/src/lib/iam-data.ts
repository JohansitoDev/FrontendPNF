/**
 * Lecturas de identidad y auditoría para los Server Components (U13). La API sigue siendo la
 * autoridad: cualquier 401/403/404 se propaga como `ApiResult` y la vista lo traduce.
 */
import type { Schemas } from "@sigap/api-client";

import { getRecord, loadOptions, type AdminRecord } from "./admin-data";
import { findResource } from "./admin-resources";
import { getApi, safeCall, safeCallWithEtag, type ApiResult } from "./api";
import { etagForVersion } from "./forms";

export type UserOut = Schemas["UserOut"];
export type RoleOut = Schemas["RoleOut"];
export type AssignmentOut = Schemas["AssignmentOut"];
export type AuditEventOut = Schemas["AuditEventOut"];
export type PermissionOut = Schemas["PermissionOut"];

export interface Paged<T> {
  items: T[];
  nextCursor: string | null;
}

function paged<T>(page: { items: T[]; next_cursor?: string | null }): Paged<T> {
  return { items: page.items, nextCursor: page.next_cursor ?? null };
}

export async function listUsers(query: {
  limit: number;
  cursor?: string;
  q?: string;
  status?: "active" | "disabled";
  unassigned?: boolean;
}): Promise<ApiResult<Paged<UserOut>>> {
  const api = await getApi();
  const result = await safeCall(() => api.GET("/api/v1/users", { params: { query } }));
  return result.ok ? { ok: true, data: paged(result.data) } : result;
}

export async function getUser(id: string): Promise<ApiResult<{ user: UserOut; etag: string }>> {
  const api = await getApi();
  const result = await safeCallWithEtag(() => api.GET("/api/v1/users/{user_id}", { params: { path: { user_id: id } } }));
  if (!result.ok) return result;
  return { ok: true, data: { user: result.data, etag: result.etag ?? etagForVersion(0) } };
}

/** Todas las asignaciones de un usuario (vigentes y revocadas), hasta 5 páginas de 100. */
export async function listAssignments(userId: string): Promise<ApiResult<AssignmentOut[]>> {
  const api = await getApi();
  const all: AssignmentOut[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 5; page += 1) {
    const result = await safeCall(() =>
      api.GET("/api/v1/users/{user_id}/roles", { params: { path: { user_id: userId }, query: { limit: 100, ...(cursor ? { cursor } : {}) } } }),
    );
    if (!result.ok) return result;
    all.push(...result.data.items);
    if (!result.data.next_cursor) break;
    cursor = result.data.next_cursor;
  }
  return { ok: true, data: all };
}

export async function listRoles(query: {
  limit: number;
  cursor?: string;
  q?: string;
  status?: "active" | "inactive";
}): Promise<ApiResult<Paged<RoleOut>>> {
  const api = await getApi();
  const result = await safeCall(() => api.GET("/api/v1/roles", { params: { query } }));
  return result.ok ? { ok: true, data: paged(result.data) } : result;
}

/** Catálogo completo de permisos (la API no lo pagina). */
export async function listPermissionCatalog(): Promise<ApiResult<PermissionOut[]>> {
  const api = await getApi();
  return safeCall(() => api.GET("/api/v1/permissions"));
}

export interface AuditQuery {
  limit: number;
  cursor?: string;
  actor_id?: string;
  resource_type?: string;
  resource_id?: string;
  action?: string;
  outcome?: "success" | "denied" | "failure";
  correlation_id?: string;
  occurred_from?: string;
  occurred_to?: string;
}

export async function listAuditEvents(query: AuditQuery): Promise<ApiResult<Paged<AuditEventOut>>> {
  const api = await getApi();
  const result = await safeCall(() => api.GET("/api/v1/audit/events", { params: { query } }));
  return result.ok ? { ok: true, data: paged(result.data) } : result;
}

/** Empleado vinculado a un usuario (código y nombre), o `null` si ya no se puede consultar. */
export async function getEmployeeSummary(id: string): Promise<{ id: string; code: string; name: string } | null> {
  const def = findResource("organizacion", "empleados");
  if (!def) return null;
  const found = await getRecord(def, id);
  if (!found.ok) return null;
  const record: AdminRecord = found.data.record;
  return { id: record.id, code: record.code, name: `${record.first_name} ${record.last_name}` };
}

/** Nombres de sedes y departamentos referidos por las asignaciones (clave: id del alcance). */
export async function scopeNames(assignments: ReadonlyArray<{ scope_type: string; scope_id: string | null }>): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  for (const [scope, apiPath] of [
    ["branch", "branches"],
    ["department", "departments"],
  ] as const) {
    const ids = [...new Set(assignments.filter((a) => a.scope_type === scope && a.scope_id).map((a) => a.scope_id as string))];
    if (ids.length === 0) continue;
    const loaded = await loadOptions(apiPath, { includeIds: ids });
    for (const option of loaded.options) names.set(option.value, option.label);
  }
  return names;
}
