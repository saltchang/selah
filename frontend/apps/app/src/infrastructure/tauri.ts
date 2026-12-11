import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { Fetch } from "@selah/api-client";

/** The commands and events of the App's Rust process, in src-tauri/src/lib.rs. */
export interface Tauri {
  readonly invoke: <T>(
    command: string,
    args?: Readonly<Record<string, unknown>>,
  ) => Promise<T>;
  readonly listen: (event: string, handler: () => void) => Promise<() => void>;
}

const tauri: Tauri = { invoke, listen };

interface ApiResponse {
  readonly status: number;
  readonly headers: readonly (readonly [string, string])[];
  readonly body: readonly number[];
}

const withoutBody = new Set([101, 204, 205, 304]);

/**
 * A `fetch` that sends each API request through the App's Rust process, which adds the token of the App session.
 * The webview never holds the token (docs/architecture/security.md#tauri-app rule 3).
 */
export const appFetch =
  ({ invoke: call }: Tauri = tauri): Fetch =>
  async (input: unknown) => {
    const request = new Request(
      input instanceof Request ? input : String(input),
    );
    const url = new URL(request.url);
    const body =
      request.body === null
        ? null
        : Array.from(new Uint8Array(await request.arrayBuffer()));
    const response = await call<ApiResponse>("api_request", {
      request: {
        method: request.method,
        path: `${url.pathname}${url.search}`,
        headers: [...request.headers],
        body,
      },
    });
    return new Response(
      withoutBody.has(response.status) ? null : new Uint8Array(response.body),
      {
        status: response.status,
        headers: response.headers.map(([name, value]) => [name, value]),
      },
    );
  };

const succeeds = (call: Readonly<Promise<unknown>>): Promise<boolean> =>
  call.then(
    () => true,
    () => false,
  );

export const appConnection = ({ invoke: call, listen: on }: Tauri = tauri) => ({
  server: () => call<string | null>("server"),
  setServer: (url: string) => succeeds(call("set_server", { url })),
  signedIn: () => call<boolean>("signed_in"),
  signIn: () => succeeds(call("sign_in")),
  on: (event: string, handler: () => void) => on(event, handler),
});
