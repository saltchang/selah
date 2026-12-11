import { expect, test, vi } from "vitest";
import { forgettingRevokedSession } from "./problem";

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
