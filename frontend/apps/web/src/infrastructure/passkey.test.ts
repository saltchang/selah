import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { identityGateway } from "./identity";
import { passkeyGateway } from "./passkey";

const answer = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

type Sent = Readonly<Pick<Request, "method" | "url" | "text">>;
const fetched = vi.fn<(request: Sent) => Promise<Response>>();

const respond = (
  ...answers: readonly Readonly<Parameters<typeof answer>>[]
) => {
  for (const [status, body] of answers)
    fetched.mockResolvedValueOnce(answer(status, body));
};

const sent = () =>
  Promise.all(
    fetched.mock.calls.map(async ([request]: readonly [Sent]) => [
      request.method,
      new URL(request.url).pathname,
      (await request.text()) || null,
    ]),
  );

const credentials = { create: vi.fn(), get: vi.fn() };
const credential = { toJSON: () => ({ id: "c1" }) };
const parsed = (options: unknown) => ({ parsed: options });

beforeEach(() => {
  fetched.mockReset();
  vi.stubGlobal("fetch", fetched);
  vi.stubGlobal("PublicKeyCredential", {
    parseCreationOptionsFromJSON: parsed,
    parseRequestOptionsFromJSON: parsed,
  });
  vi.stubGlobal("navigator", { credentials });
  credentials.create.mockReset().mockResolvedValue(credential);
  credentials.get.mockReset().mockResolvedValue(credential);
});
afterEach(() => vi.unstubAllGlobals());

const gateway = () => passkeyGateway("http://selah.test");
const signIn = () => identityGateway("http://selah.test").signInWithPasskey();
const options = { challenge: "abc" };

test("lists the passkeys", async () => {
  respond([
    200,
    {
      items: [
        {
          id: "p1",
          name: "Phone",
          created_at: "2026-12-01T00:00:00Z",
          last_used_at: null,
        },
      ],
    },
  ]);

  expect(await gateway().list()).toEqual({
    ok: true,
    value: [
      {
        id: "p1",
        name: "Phone",
        createdAt: "2026-12-01T00:00:00Z",
        lastUsedAt: null,
      },
    ],
  });
});

test("registers the passkey that the device created", async () => {
  respond([200, { options }], [204]);

  expect(await gateway().register?.("Phone")).toEqual({
    ok: true,
    value: null,
  });
  expect(credentials.create).toHaveBeenCalledWith({
    publicKey: { parsed: options },
  });
  expect(await sent()).toEqual([
    ["POST", "/api/v1/passkeys/registration", '{"name":"Phone"}'],
    ["POST", "/api/v1/passkeys", '{"credential":{"id":"c1"}}'],
  ]);
});

test("asks the device for nothing when the server refuses the name", async () => {
  respond([422, { request_id: "r1" }]);

  expect(await gateway().register?.(" ")).toEqual({
    ok: false,
    error: { kind: "invalid", requestId: "r1" },
  });
  expect(credentials.create).not.toHaveBeenCalled();
});

test.each([
  [409, "alreadyExists"],
  [422, "unexpected"],
])(
  "returns the failure when the server answers %i to the new passkey",
  async (status, kind) => {
    respond([200, { options }], [status, { request_id: "r1" }]);

    expect(await gateway().register?.("Phone")).toEqual({
      ok: false,
      error: { kind, requestId: "r1" },
    });
  },
);

test.each([
  ["NotAllowedError", "cancelled"],
  ["AbortError", "cancelled"],
  ["InvalidStateError", "alreadyExists"],
  ["NotSupportedError", "unsupported"],
  ["SecurityError", "wrongAddress"],
])("maps the %s of the device to %s", async (name, kind) => {
  respond([200, { options }]);
  credentials.create.mockRejectedValue(new DOMException("no", name));

  expect(await gateway().register?.("Phone")).toEqual({
    ok: false,
    error: { kind },
  });
});

test("fails when the options of the server cannot be read", async () => {
  respond([200, { options }]);
  credentials.create.mockRejectedValue(new TypeError("no"));

  expect(await gateway().register?.("Phone")).toEqual({
    ok: false,
    error: { kind: "unexpected" },
  });
});

test("removes a passkey", async () => {
  respond([204]);

  expect(await gateway().remove("p1")).toEqual({ ok: true, value: null });
  expect(await sent()).toEqual([["DELETE", "/api/v1/passkeys/p1", null]]);
});

test("signs in with the passkey that the device answers with", async () => {
  respond([200, { options }], [204]);

  expect(await signIn()).toEqual({ ok: true, value: null });
  expect(credentials.get).toHaveBeenCalledWith({
    publicKey: { parsed: options },
  });
  expect(await sent()).toEqual([
    ["POST", "/api/v1/sign-in/passkey", null],
    ["POST", "/api/v1/session/passkey", '{"credential":{"id":"c1"}}'],
  ]);
});

test("asks the device for nothing when the server starts no sign-in", async () => {
  respond([429, { request_id: "r1" }]);

  expect(await signIn()).toEqual({
    ok: false,
    error: { kind: "rateLimited", requestId: "r1" },
  });
  expect(credentials.get).not.toHaveBeenCalled();
});

test("reports a cancelled sign-in when the device answers with no passkey", async () => {
  respond([200, { options }]);
  credentials.get.mockResolvedValue(null);

  expect(await signIn()).toEqual({ ok: false, error: { kind: "cancelled" } });
});

test("reports a browser without passkeys", async () => {
  vi.stubGlobal("PublicKeyCredential", undefined);
  respond([200, { options }]);

  expect(await signIn()).toEqual({ ok: false, error: { kind: "unsupported" } });
});
