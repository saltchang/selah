import { afterEach, expect, test, vi } from "vitest";
import { identityGateway } from "./identity";

const respond = (status: number, body?: unknown) =>
  vi.stubGlobal(
    "fetch",
    vi.fn(() =>
      Promise.resolve(
        new Response(body === undefined ? null : JSON.stringify(body), {
          status,
          headers: { "content-type": "application/problem+json" },
        }),
      ),
    ),
  );

const sent = async () => {
  const [request] = vi.mocked(fetch).mock.calls[0] as [Request];
  return {
    method: request.method,
    url: request.url,
    body: (await request.text()) || null,
  };
};

// openapi-fetch reads `fetch` when it creates the client, so each test creates the gateway after its stub.
const gateway = () => identityGateway("http://selah.test");

afterEach(() => vi.unstubAllGlobals());

test("sends the setup link's token and the password", async () => {
  respond(204);

  const result = await gateway().setPassword("t1", "correct horse battery");

  expect(result).toEqual({ ok: true, value: null });
  expect(await sent()).toEqual({
    method: "POST",
    url: "http://selah.test/api/v1/password-setup",
    body: JSON.stringify({ token: "t1", password: "correct horse battery" }),
  });
});

test("sends the email and the password to sign in", async () => {
  respond(204);

  const result = await gateway().signIn(
    "a@selah.test",
    "correct horse battery",
  );

  expect(result).toEqual({ ok: true, value: null });
  expect(await sent()).toEqual({
    method: "POST",
    url: "http://selah.test/api/v1/session",
    body: JSON.stringify({
      email: "a@selah.test",
      password: "correct horse battery",
    }),
  });
});

test("deletes the session to sign out", async () => {
  respond(204);

  expect(await gateway().signOut()).toEqual({ ok: true, value: null });
  expect(await sent()).toEqual({
    method: "DELETE",
    url: "http://selah.test/api/v1/session",
    body: null,
  });
});

test("sends the code challenge and returns the App authorization code", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(() =>
      Promise.resolve(
        new Response(JSON.stringify({ code: "c1" }), {
          status: 201,
          headers: { "content-type": "application/json" },
        }),
      ),
    ),
  );

  expect(await gateway().authorizeApp("x".repeat(43))).toEqual({
    ok: true,
    value: "c1",
  });
  expect(await sent()).toEqual({
    method: "POST",
    url: "http://selah.test/api/v1/app-authorizations",
    body: JSON.stringify({ code_challenge: "x".repeat(43) }),
  });
});

test("returns the error of a refused App authorization", async () => {
  respond(401, { type: "/problems/x", title: "x", status: 401 });

  expect(await gateway().authorizeApp("x".repeat(43))).toEqual({
    ok: false,
    error: { kind: "unauthenticated" },
  });
});

test.each([
  [401, "unauthenticated"],
  [404, "notFound"],
  [422, "invalid"],
  [429, "rateLimited"],
  [503, "unavailable"],
  [500, "unexpected"],
])("turns a %i problem into an %s error", async (status, kind) => {
  respond(status, {
    type: "/problems/x",
    title: "x",
    status,
    request_id: "r1",
  });

  expect(await gateway().signIn("a@selah.test", "wrong password!")).toEqual({
    ok: false,
    error: { kind, requestId: "r1" },
  });
});

test("returns an unavailable error when the request fails", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.reject(new TypeError("Failed to fetch"))),
  );

  expect(await gateway().signOut()).toEqual({
    ok: false,
    error: { kind: "unavailable" },
  });
  expect(await gateway().authorizeApp("x".repeat(43))).toEqual({
    ok: false,
    error: { kind: "unavailable" },
  });
});
