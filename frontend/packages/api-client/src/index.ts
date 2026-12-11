import createClient, { type ClientOptions } from "openapi-fetch";
import type { components, paths } from "./schema";

export type Schemas = components["schemas"];
export type ApiClient = ReturnType<typeof createApiClient>;
/** What openapi-fetch calls to send a request. */
export type Fetch = NonNullable<ClientOptions["fetch"]>;

/** `fetch` replaces the browser's `fetch`, as the Tauri App's does to send requests through its Rust process. */
export const createApiClient = (baseUrl: string, fetch?: Fetch) =>
  createClient<paths>({ baseUrl, fetch });
