import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { Fetch } from "@selah/api-client";
import {
  signedOut,
  type IdentityGateway,
} from "@selah/core/application/identity";
import type { DownloadScoreFile } from "@selah/core/application/scoreFile";
import { failure, unreachable } from "web/infrastructure/problem";

/** The commands and events of the App's Rust process, in src-tauri/src/lib.rs. */
export interface Tauri {
  readonly invoke: <T>(
    command: string,
    args?: Readonly<Record<string, unknown>>,
  ) => Promise<T>;
  readonly listen: (event: string, handler: () => void) => Promise<() => void>;
}

const tauri: Tauri = { invoke, listen };

interface ResponseHead {
  readonly status: number;
  readonly headers: readonly (readonly [string, string])[];
}

/** Reads the response that `api_request` frames in src-tauri/src/server.rs: head length, JSON head, then body. */
const unframed = (framed: Readonly<ArrayBuffer>) => {
  const headLength = new DataView(framed).getUint32(0);
  const head = JSON.parse(
    new TextDecoder().decode(new Uint8Array(framed, 4, headLength)),
  ) as ResponseHead;
  return { ...head, body: new Uint8Array(framed, 4 + headLength) };
};

const withoutBody = new Set([204, 205, 304]);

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
    const response = unframed(
      await call<ArrayBuffer>("api_request", {
        request: {
          method: request.method,
          path: `${url.pathname}${url.search}`,
          headers: [...request.headers],
          body,
        },
      }),
    );
    return new Response(
      withoutBody.has(response.status) ? null : response.body,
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
  reauthenticate: () => succeeds(call("reauthenticate")),
  on,
});

/**
 * Signs out on the server, which revokes the App session's token, and then deletes the token in the Rust process.
 * The token stays while the server is unreachable, so the member can sign out again.
 */
export const appSignOut = (
  gateway: Pick<IdentityGateway, "signOut">,
  { invoke: call }: Tauri = tauri,
): Pick<IdentityGateway, "signOut"> => ({
  signOut: async () => {
    const result = await gateway.signOut();
    if (signedOut(result)) await call("forget_session");
    return result;
  },
});

/** Lets the member pick where the Rust process writes a score file. A member who picks no place has no error. */
export const appDownload =
  ({ invoke: call }: Tauri = tauri): DownloadScoreFile =>
  async (fileId, name) => {
    try {
      const status = await call<number>("save_score_file", { fileId, name });
      return status === 200
        ? { ok: true, value: null }
        : failure(status, undefined);
    } catch (reason) {
      return reason === "storage"
        ? { ok: false, error: { kind: "storageFailed" } }
        : unreachable;
    }
  };
