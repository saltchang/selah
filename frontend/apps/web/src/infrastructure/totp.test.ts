import { afterEach, expect, test, vi } from "vitest";
import { totpGateway } from "./totp";

const respond = (status: number, body?: unknown) =>
  vi.stubGlobal(
    "fetch",
    vi.fn(() =>
      Promise.resolve(
        new Response(body === undefined ? null : JSON.stringify(body), {
          status,
          headers: { "content-type": "application/json" },
        }),
      ),
    ),
  );

const sent = async () => {
  const [request] = vi.mocked(fetch).mock.calls[0] as [Request];
  return [
    request.method,
    new URL(request.url).pathname,
    (await request.text()) || null,
  ];
};

const gateway = () => totpGateway("http://selah.test");
const code = JSON.stringify({ code: "123456" });

afterEach(() => vi.unstubAllGlobals());

test("reads whether TOTP is enabled", async () => {
  respond(200, { enabled: true, recovery_codes_left: 8 });

  expect(await gateway().status()).toEqual({
    ok: true,
    value: { enabled: true, recoveryCodesLeft: 8 },
  });
  expect(await sent()).toEqual(["GET", "/api/v1/totp", null]);
});

test("asks for a new secret", async () => {
  const enrolment = { secret: "JBSW", uri: "otpauth://totp/x" };
  respond(200, enrolment);

  expect(await gateway().enrol()).toEqual({ ok: true, value: enrolment });
  expect(await sent()).toEqual(["POST", "/api/v1/totp/enrolment", null]);
});

test("enables TOTP with a code and returns the recovery codes", async () => {
  respond(200, { codes: ["a", "b"] });

  expect(await gateway().activate("123456")).toEqual({
    ok: true,
    value: ["a", "b"],
  });
  expect(await sent()).toEqual(["POST", "/api/v1/totp/activation", code]);
});

test("disables TOTP with a code", async () => {
  respond(204);

  expect(await gateway().deactivate("123456")).toEqual({
    ok: true,
    value: null,
  });
  expect(await sent()).toEqual(["POST", "/api/v1/totp/deactivation", code]);
});

test("replaces the recovery codes with a code", async () => {
  respond(200, { codes: ["c"] });

  expect(await gateway().regenerateRecoveryCodes("123456")).toEqual({
    ok: true,
    value: ["c"],
  });
  expect(await sent()).toEqual(["POST", "/api/v1/totp/recovery-codes", code]);
});

test("returns the error of a refused code", async () => {
  respond(429, { request_id: "r1" });

  expect(await gateway().activate("123456")).toEqual({
    ok: false,
    error: { kind: "rateLimited", requestId: "r1" },
  });
});

test("returns an unavailable error when the request fails", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.reject(new TypeError("Failed to fetch"))),
  );

  expect(await gateway().status()).toEqual({
    ok: false,
    error: { kind: "unavailable" },
  });
});
