/**
 * Cliente tipado de la API SIGAP: tipos generados por openapi-typescript (`schema.d.ts`, sin
 * edición manual) y cliente openapi-fetch. Regenerar con `pnpm api-client:generate`.
 */
import createClient, { type ClientOptions } from "openapi-fetch";

import type { components, paths } from "./schema";

export type { components, paths };
export type Schemas = components["schemas"];

export function createApiClient(options: ClientOptions) {
  return createClient<paths>(options);
}

export type ApiClient = ReturnType<typeof createApiClient>;
