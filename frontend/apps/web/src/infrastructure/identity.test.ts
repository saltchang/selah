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

  expect(result).toEqual({ ok: true, value: "signedIn" });
  expect(await sent()).toEqual({
    method: "POST",
    url: "http://selah.test/api/v1/session",
    body: JSON.stringify({
      email: "a@selah.test",
      password: "correct horse battery",
    }),
  });
});

test("says that the server waits for a code after the password", async () => {
  respond(202);

  expect(
    await gateway().signIn("a@selah.test", "correct horse battery"),
  ).toEqual({ ok: true, value: "needsCode" });
});

test("sends the code and returns the number of recovery codes left", async () => {
  respond(200, { recovery_codes_left: 9 });

  expect(await gateway().finishSignIn("123456")).toEqual({
    ok: true,
    value: 9,
  });
  expect(await sent()).toEqual({
    method: "POST",
    url: "http://selah.test/api/v1/session/totp",
    body: JSON.stringify({ code: "123456" }),
  });
});

test("returns the error of a wrong code", async () => {
  respond(422, { request_id: "r1" });

  expect(await gateway().finishSignIn("123456")).toEqual({
    ok: false,
    error: { kind: "invalid", requestId: "r1" },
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

test("reads whether the deployment offers a sign-in link", async () => {
  respond(200, { sign_in_link: true });

  expect(await gateway().signInMethods()).toEqual({
    ok: true,
    value: { signInLink: true },
  });
  expect(await sent()).toEqual({
    method: "GET",
    url: "http://selah.test/api/v1/sign-in-methods",
    body: null,
  });
});

test("reads the role of the signed-in member", async () => {
  respond(200, { role: "editor" });

  expect(await gateway().currentRole()).toEqual({ ok: true, value: "editor" });
  expect(await sent()).toEqual({
    method: "GET",
    url: "http://selah.test/api/v1/me",
    body: null,
  });
});

test("returns the error when the role cannot be read", async () => {
  respond(503, { request_id: "r1" });

  expect(await gateway().currentRole()).toEqual({
    ok: false,
    error: { kind: "unavailable", requestId: "r1" },
  });
});

test("sends the email to request a sign-in link", async () => {
  respond(202);

  expect(await gateway().requestSignInLink("a@selah.test", null)).toEqual({
    ok: true,
    value: null,
  });
  expect(await sent()).toEqual({
    method: "POST",
    url: "http://selah.test/api/v1/sign-in-links",
    body: JSON.stringify({ email: "a@selah.test" }),
  });
});

test("sends the App sign-in request with the email", async () => {
  respond(202);

  await gateway().requestSignInLink("a@selah.test", {
    codeChallenge: "c1",
    state: "s1",
  });

  expect((await sent()).body).toBe(
    JSON.stringify({
      email: "a@selah.test",
      app_sign_in: { code_challenge: "c1", state: "s1" },
    }),
  );
});

test("returns the App sign-in request that the browser carried to the sign-in with a link", async () => {
  respond(200, { code_challenge: "c1", state: "s1" });

  expect(await gateway().signInWithLink("t1")).toEqual({
    ok: true,
    value: { next: "signedIn", app: { codeChallenge: "c1", state: "s1" } },
  });
});

test.each<[object, object | null]>([
  [{}, null],
  [
    { app_sign_in: { code_challenge: "c1", state: "s1" } },
    { codeChallenge: "c1", state: "s1" },
  ],
])(
  "says that the server waits for a code after the sign-in link (%j)",
  async (body: Readonly<object>, app: Readonly<object> | null) => {
    respond(202, body);

    expect(await gateway().signInWithLink("t1")).toEqual({
      ok: true,
      value: { next: "needsCode", app },
    });
  },
);

test("sends the sign-in link's token to sign in", async () => {
  respond(204);

  expect(await gateway().signInWithLink("t1")).toEqual({
    ok: true,
    value: { next: "signedIn", app: null },
  });
  expect(await sent()).toEqual({
    method: "POST",
    url: "http://selah.test/api/v1/sign-in-links/session",
    body: JSON.stringify({ token: "t1" }),
  });
});

test("returns the error of a failed sign-in methods request", async () => {
  respond(503, { request_id: "r1" });

  expect(await gateway().signInMethods()).toEqual({
    ok: false,
    error: { kind: "unavailable", requestId: "r1" },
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

test("lists the providers that the server configured", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(() =>
      Promise.resolve(
        new Response(JSON.stringify({ items: ["google"] }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      ),
    ),
  );

  expect(await gateway().signInProviders()).toEqual({
    ok: true,
    value: ["google"],
  });
  expect(await sent()).toEqual({
    method: "GET",
    url: "http://selah.test/api/v1/sign-in-providers",
    body: null,
  });
});

test("returns the failure when the providers cannot be listed", async () => {
  respond(500, { request_id: "r1" });

  expect(await gateway().signInProviders()).toEqual({
    ok: false,
    error: { kind: "unexpected", requestId: "r1" },
  });
});
