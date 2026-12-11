import { musicWorkReader } from "web/infrastructure/library";
import { expect, test, vi } from "vitest";
import { appConnection, appFetch, type Tauri } from "./tauri";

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

test("sends an API request through the Rust process with its path, headers and body", async () => {
  const { tauri, invoke } = tauriAnswering(() => ({
    status: 201,
    headers: [["content-type", "application/json"]],
    body: bytes('{"id":"w1"}'),
  }));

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
  const { tauri, invoke } = tauriAnswering(() => ({
    status: 204,
    headers: [],
    body: [],
  }));

  const response = await appFetch(tauri)(
    new Request("tauri://localhost/api/v1/session", { method: "DELETE" }),
  );

  expect(invoke.mock.calls[0]?.[1]).toMatchObject({
    request: { method: "DELETE", body: null },
  });
  expect(response.status).toBe(204);
});

test("lets the web client's adapter read the music works through the Rust process", async () => {
  const { tauri } = tauriAnswering(() => ({
    status: 200,
    headers: [["content-type", "application/json"]],
    body: bytes(
      JSON.stringify({
        items: [
          { id: "w1", title: "Amazing Grace", version_count: 1, revision: 1 },
        ],
        next_cursor: null,
      }),
    ),
  }));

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
});
