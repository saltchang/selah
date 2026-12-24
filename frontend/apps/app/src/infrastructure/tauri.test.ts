import { musicWorkReader } from "web/infrastructure/library";
import { expect, test, vi } from "vitest";
import {
  appConnection,
  appDownload,
  appFetch,
  appSignOut,
  type Tauri,
} from "./tauri";

const tauriAnswering = (answer: (command: string) => unknown) => {
  const invoke = vi.fn((command: string, _args?: unknown) => {
    const value = answer(command);
    return value instanceof Error
      ? Promise.reject(value)
      : Promise.resolve(value);
  });
  return {
    tauri: { invoke, listen: vi.fn() } as unknown as Tauri,
    invoke,
  };
};

const bytes = (text: string) => Array.from(new TextEncoder().encode(text));

/** A response as `api_request` frames it: head length, JSON head, then body. */
const framed = (
  status: number,
  headers: readonly (readonly [string, string])[],
  body: string | ArrayLike<number>,
): ArrayBuffer => {
  const head = new TextEncoder().encode(JSON.stringify({ status, headers }));
  const content =
    typeof body === "string" ? new TextEncoder().encode(body) : body;
  const all = new Uint8Array(4 + head.length + content.length);
  new DataView(all.buffer).setUint32(0, head.length);
  all.set(head, 4);
  all.set(content, 4 + head.length);
  return all.buffer;
};

test("sends an API request through the Rust process with its path, headers and body", async () => {
  const { tauri, invoke } = tauriAnswering(() =>
    framed(201, [["content-type", "application/json"]], '{"id":"w1"}'),
  );

  const response = await appFetch(tauri)(
    new Request("tauri://localhost/api/v1/music-works?x=1", {
      method: "POST",
      headers: { "Idempotency-Key": "k1", "Content-Type": "application/json" },
      body: '{"title":"Amazing Grace"}',
    }),
  );

  expect(invoke).toHaveBeenCalledWith("api_request", {
    request: {
      method: "POST",
      path: "/api/v1/music-works?x=1",
      headers: [
        ["content-type", "application/json"],
        ["idempotency-key", "k1"],
      ],
      body: bytes('{"title":"Amazing Grace"}'),
    },
  });
  expect(response.status).toBe(201);
  expect(await response.json()).toEqual({ id: "w1" });
});

test("sends a request without a body as a null body", async () => {
  const { tauri, invoke } = tauriAnswering(() => framed(204, [], ""));

  const response = await appFetch(tauri)(
    new Request("tauri://localhost/api/v1/session", { method: "DELETE" }),
  );

  expect(invoke.mock.calls[0]?.[1]).toMatchObject({
    request: { method: "DELETE", body: null },
  });
  expect(response.status).toBe(204);
});

test("lets the web client's adapter read the music works through the Rust process", async () => {
  const { tauri } = tauriAnswering(() =>
    framed(
      200,
      [["content-type", "application/json"]],
      JSON.stringify({
        items: [
          { id: "w1", title: "Amazing Grace", version_count: 1, revision: 1 },
        ],
        next_cursor: null,
      }),
    ),
  );

  const page = await musicWorkReader("tauri://localhost", appFetch(tauri)).list(
    null,
  );

  expect(page).toEqual({
    ok: true,
    value: {
      items: [
        { id: "w1", title: "Amazing Grace", versionCount: 1, revision: 1 },
      ],
      nextCursor: null,
    },
  });
});

test("reads an unreachable Rust process as an unreachable server", async () => {
  const { tauri } = tauriAnswering(() => new Error("unreachable"));

  const page = await musicWorkReader("tauri://localhost", appFetch(tauri)).list(
    null,
  );

  expect(page).toEqual({ ok: false, error: { kind: "unavailable" } });
});

test("asks the Rust process for the server and whether a member signed in", async () => {
  const { tauri } = tauriAnswering((command) =>
    command === "server" ? "https://selah.example.org/" : true,
  );
  const connection = appConnection(tauri);

  expect(await connection.server()).toBe("https://selah.example.org/");
  expect(await connection.signedIn()).toBe(true);
});

test("reports whether the Rust process kept the server and opened the browser", async () => {
  const { tauri, invoke } = tauriAnswering((command) =>
    command === "set_server" ? new Error("invalidServer") : null,
  );
  const connection = appConnection(tauri);

  expect(await connection.setServer("selah")).toBe(false);
  expect(invoke).toHaveBeenCalledWith("set_server", { url: "selah" });
  expect(await connection.signIn()).toBe(true);
  expect(await connection.reauthenticate()).toBe(true);
  expect(invoke).toHaveBeenLastCalledWith("reauthenticate");
});

test("reads a body larger than 10 MB from the Rust process byte for byte", async () => {
  const body = new Uint8Array(11 * 1024 * 1024).map((_, index) => index % 251);
  const { tauri } = tauriAnswering(() =>
    framed(200, [["content-type", "application/pdf"]], body),
  );

  const response = await appFetch(tauri)(
    new Request("tauri://localhost/api/v1/score-files/f1/content"),
  );

  expect(response.headers.get("content-type")).toBe("application/pdf");
  const received = new Uint8Array(await response.arrayBuffer());
  expect(received.length).toBe(body.length);
  expect(received.every((byte, index) => byte === body[index])).toBe(true);
});

test.each([
  ["signed out", { ok: true, value: null }],
  ["already signed out", { ok: false, error: { kind: "unauthenticated" } }],
] as const)(
  "deletes the token in the Rust process once the server %s",
  async (_name, result) => {
    const { tauri, invoke } = tauriAnswering(() => null);
    const gateway = { signOut: vi.fn(() => Promise.resolve(result)) };

    expect(await appSignOut(gateway, tauri).signOut()).toEqual(result);
    expect(gateway.signOut).toHaveBeenCalled();
    expect(invoke).toHaveBeenCalledWith("forget_session");
  },
);

test("keeps the token while the server cannot sign the member out", async () => {
  const { tauri, invoke } = tauriAnswering(() => null);
  const unavailable = { ok: false, error: { kind: "unavailable" } } as const;

  const result = await appSignOut(
    { signOut: () => Promise.resolve(unavailable) },
    tauri,
  ).signOut();

  expect(result).toEqual(unavailable);
  expect(invoke).not.toHaveBeenCalled();
});

test.each([
  ["saved the file", () => Promise.resolve(200), { ok: true, value: null }],
  [
    "found no such file",
    () => Promise.resolve(404),
    { ok: false, error: { kind: "notFound" } },
  ],
  [
    "could not write the file",
    () => Promise.reject("storage"),
    { ok: false, error: { kind: "storageFailed" } },
  ],
  [
    "could not reach the server",
    () => Promise.reject("unreachable"),
    { ok: false, error: { kind: "unavailable" } },
  ],
] as const)(
  "reports that the Rust process %s",
  async (_name, answer, result) => {
    const invoke = vi.fn(answer);
    const download = appDownload({
      invoke,
      listen: vi.fn(),
    } as unknown as Tauri);

    expect(await download("f1", "101 Grace staff.pdf")).toEqual(result);
    expect(invoke).toHaveBeenCalledWith("save_score_file", {
      fileId: "f1",
      name: "101 Grace staff.pdf",
    });
  },
);
