/**
 * Lecturas de los recursos administrables para los Server Components (U12). Normaliza las
 * respuestas de los distintos endpoints a registros genéricos; la API sigue siendo la autoridad.
 */
import { getApi, safeCall, safeCallWithEtag, type ApiResult } from "./api";
import type { Option, ResourceDef } from "./admin-resources";
import { etagForVersion } from "./forms";

export interface AdminRecord {
  id: string;
  code: string;
  name: string;
  status: string;
  version: number;
  created_at: string;
  updated_at: string;
  [key: string]: unknown;
}

export interface ListQuery {
  limit?: number;
  cursor?: string;
  q?: string;
  status?: "active" | "inactive";
  parent_id?: string;
  brand_id?: string;
  branch_id?: string;
}

export interface RecordPage {
  items: AdminRecord[];
  nextCursor: string | null;
}

type Api = Awaited<ReturnType<typeof getApi>>;
interface RawResult {
  data?: unknown;
  error?: unknown;
  response: Response;
}

const LISTERS: Record<string, (api: Api, query: ListQuery) => Promise<RawResult>> = {
  rubrics: (api, query) => api.GET("/api/v1/rubrics", { params: { query } }),
  categories: (api, query) => api.GET("/api/v1/categories", { params: { query } }),
  units: (api, query) => api.GET("/api/v1/units", { params: { query } }),
  brands: (api, query) => api.GET("/api/v1/brands", { params: { query } }),
  models: (api, query) => api.GET("/api/v1/models", { params: { query } }),
  branches: (api, query) => api.GET("/api/v1/branches", { params: { query } }),
  departments: (api, query) => api.GET("/api/v1/departments", { params: { query } }),
  locations: (api, query) => api.GET("/api/v1/locations", { params: { query } }),
  employees: (api, query) => api.GET("/api/v1/employees", { params: { query } }),
};

const GETTERS: Record<string, (api: Api, id: string) => Promise<RawResult>> = {
  rubrics: (api, id) => api.GET("/api/v1/rubrics/{rubric_id}", { params: { path: { rubric_id: id } } }),
  categories: (api, id) => api.GET("/api/v1/categories/{category_id}", { params: { path: { category_id: id } } }),
  units: (api, id) => api.GET("/api/v1/units/{unit_id}", { params: { path: { unit_id: id } } }),
  brands: (api, id) => api.GET("/api/v1/brands/{brand_id}", { params: { path: { brand_id: id } } }),
  models: (api, id) => api.GET("/api/v1/models/{model_id}", { params: { path: { model_id: id } } }),
  branches: (api, id) => api.GET("/api/v1/branches/{branch_id}", { params: { path: { branch_id: id } } }),
  departments: (api, id) => api.GET("/api/v1/departments/{department_id}", { params: { path: { department_id: id } } }),
  locations: (api, id) => api.GET("/api/v1/locations/{location_id}", { params: { path: { location_id: id } } }),
  employees: (api, id) => api.GET("/api/v1/employees/{employee_id}", { params: { path: { employee_id: id } } }),
};

export async function listRecords(def: ResourceDef, query: ListQuery): Promise<ApiResult<RecordPage>> {
  return listByPath(def.apiPath, query);
}

async function listByPath(apiPath: string, query: ListQuery): Promise<ApiResult<RecordPage>> {
  const api = await getApi();
  const lister = LISTERS[apiPath];
  if (!lister) throw new Error(`Recurso sin listado: ${apiPath}`);
  const result = await safeCall(() => lister(api, query));
  if (!result.ok) return result;
  const page = result.data as { items: AdminRecord[]; next_cursor?: string | null };
  return { ok: true, data: { items: page.items, nextCursor: page.next_cursor ?? null } };
}

export async function getRecord(
  def: ResourceDef,
  id: string,
): Promise<ApiResult<{ record: AdminRecord; etag: string }>> {
  const api = await getApi();
  const getter = GETTERS[def.apiPath];
  if (!getter) throw new Error(`Recurso sin consulta: ${def.apiPath}`);
  const result = await safeCallWithEtag(() => getter(api, id));
  if (!result.ok) return result;
  const record = result.data as AdminRecord;
  return { ok: true, data: { record, etag: result.etag ?? etagForVersion(record.version) } };
}

/**
 * Opciones de un `<select>` (máximo 100 por la paginación de la API; `truncated` avisa si hay más).
 * `branchId` acota a una sede (ubicaciones) para no perder opciones válidas por el límite de 100.
 */
export async function loadOptions(
  apiPath: string,
  extra?: { includeIds?: string[]; branchId?: string },
): Promise<{ options: Option[]; truncated: boolean }> {
  const api = await getApi();
  const lister = LISTERS[apiPath];
  const getter = GETTERS[apiPath];
  if (!lister || !getter) return { options: [], truncated: false };
  const result = await listByPath(apiPath, { limit: 100, status: "active", ...(extra?.branchId ? { branch_id: extra.branchId } : {}) });
  const options: Option[] = result.ok ? result.data.items.map((i) => toOption(i)) : [];
  // Un registro ya elegido (p. ej. un padre inactivo) debe poder mostrarse aunque no esté en la lista.
  for (const id of extra?.includeIds ?? []) {
    if (options.some((o) => o.value === id)) continue;
    const found = await safeCall(() => getter(api, id));
    if (found.ok) options.push(toOption(found.data as AdminRecord));
  }
  return { options, truncated: result.ok && result.data.nextCursor !== null };
}

function toOption(record: AdminRecord): Option {
  const group = typeof record.branch_id === "string" ? record.branch_id : undefined;
  return { value: record.id, label: `${record.code} · ${record.name}`, ...(group ? { group } : {}) };
}
