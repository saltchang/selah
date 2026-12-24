import { expect, test, vi } from "vitest";
import { forgettingRevokedSession, reauthenticating } from "./problem";

const answering = (status: number, type: string) => () =>
  Promise.resolve(
    new Response(JSON.stringify({ type }), {
      status,
      headers: { "content-type": "application/problem+json" },
    }),
  );

const request = new Request("https://selah.test/api/v1/music-works");

test("deletes the offline storage before it hands on a response that says the server revoked the session", async () => {
  const forget = vi.fn(() => Promise.resolve());
  const fetch = forgettingRevokedSession(
    answering(401, "/problems/session-revoked"),
    forget,
  );

  const response = await fetch(request);

  expect(forget).toHaveBeenCalledOnce();
  expect(await response.json()).toEqual({ type: "/problems/session-revoked" });
});

test("keeps the offline storage when the session expired or a request failed otherwise", async () => {
  const forget = vi.fn(() => Promise.resolve());

  await forgettingRevokedSession(
    answering(401, "/problems/unauthenticated"),
    forget,
  )(request);
  await forgettingRevokedSession(
    answering(403, "/problems/session-revoked"),
    forget,
  )(request);
  await forgettingRevokedSession(
    () => Promise.resolve(new Response("not json", { status: 401 })),
    forget,
  )(request);

  expect(forget).not.toHaveBeenCalled();
});

const tooOld = answering(403, "/problems/reauthentication-required");

test("sends a refused operation again with the same body once the member verified their identity", async () => {
  const bodies: string[] = [];
  const answers = [tooOld, () => Promise.resolve(new Response("done"))];
  const ask = vi.fn(() => Promise.resolve(true));
  const fetch = reauthenticating(async (input: unknown) => {
    bodies.push(await (input as Request).text());
    return (answers.shift() ?? tooOld)();
  }, ask);

  const response = await fetch(
    new Request("https://selah.test/api/v1/passkeys", {
      method: "POST",
      body: "name",
    }),
  );

  expect(await response.text()).toBe("done");
  expect(bodies).toEqual(["name", "name"]);
  expect(ask).toHaveBeenCalledOnce();
});

test("hands on the refusal when the member cancels", async () => {
  const send = vi.fn(tooOld);

  const response = await reauthenticating(send, () => Promise.resolve(false))(
    request,
  );

  expect(send).toHaveBeenCalledOnce();
  expect(await response.json()).toEqual({
    type: "/problems/reauthentication-required",
  });
});

test("does not ask the member to verify after another refusal", async () => {
  const ask = vi.fn(() => Promise.resolve(true));

  await reauthenticating(answering(403, "/problems/forbidden"), ask)(request);
  await reauthenticating(
    answering(401, "/problems/reauthentication-required"),
    ask,
  )(request);

  expect(ask).not.toHaveBeenCalled();
});
