import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { reauthenticationGateway } from "./reauthentication";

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

const get = vi.fn();
const options = { challenge: "abc" };
const gateway = () => reauthenticationGateway("http://selah.test");

beforeEach(() => {
  fetched.mockReset();
  vi.stubGlobal("fetch", fetched);
  vi.stubGlobal("PublicKeyCredential", {
    parseCreationOptionsFromJSON: vi.fn(),
    parseRequestOptionsFromJSON: (value: unknown) => value,
  });
  vi.stubGlobal("navigator", { credentials: { get } });
  get.mockReset().mockResolvedValue({ toJSON: () => ({ id: "c1" }) });
});
afterEach(() => vi.unstubAllGlobals());

test("reads how the member can verify", async () => {
  const methods = { passkey: true, password: true, code: false };
  respond([200, methods]);

  expect(await gateway().methods()).toEqual({ ok: true, value: methods });
  expect(await sent()).toEqual([["GET", "/api/v1/reauthentication", null]]);
});

test("verifies with the password, and with a code when there is one", async () => {
  respond([204], [204]);

  await gateway().withPassword("secret", null);
  expect(await gateway().withPassword("secret", "123456")).toEqual({
    ok: true,
    value: null,
  });
  expect(await sent()).toEqual([
    ["POST", "/api/v1/reauthentication/password", '{"password":"secret"}'],
    [
      "POST",
      "/api/v1/reauthentication/password",
      '{"password":"secret","code":"123456"}',
    ],
  ]);
});

test("verifies with the passkey that the device answers with", async () => {
  respond([200, { options }], [204]);

  expect(await gateway().withPasskey()).toEqual({ ok: true, value: null });
  expect(get).toHaveBeenCalledWith({ publicKey: options });
  expect(await sent()).toEqual([
    ["POST", "/api/v1/reauthentication/passkey-challenge", null],
    ["POST", "/api/v1/reauthentication/passkey", '{"credential":{"id":"c1"}}'],
  ]);
});

test("asks the device for nothing when the server gives no challenge", async () => {
  respond([429, {}]);

  expect(await gateway().withPasskey()).toMatchObject({
    ok: false,
    error: { kind: "rateLimited" },
  });
  expect(get).not.toHaveBeenCalled();
});

test("reports that the member cancelled the passkey", async () => {
  respond([200, { options }]);
  get.mockRejectedValue(new DOMException("no", "NotAllowedError"));

  expect(await gateway().withPasskey()).toEqual({
    ok: false,
    error: { kind: "cancelled" },
  });
});

test("says whether the member verified their identity recently", async () => {
  respond([204], [403, { type: "/problems/reauthentication-required" }]);

  expect(await gateway().ensureRecent()).toEqual({ ok: true, value: null });
  expect(await gateway().ensureRecent()).toMatchObject({
    ok: false,
    error: { kind: "reauthenticationRequired" },
  });
});
