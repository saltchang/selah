import createClient from "openapi-fetch";
import type { components, paths } from "./schema";

export type Schemas = components["schemas"];
export type ApiClient = ReturnType<typeof createApiClient>;

export const createApiClient = (baseUrl: string) =>
  createClient<paths>({ baseUrl });
