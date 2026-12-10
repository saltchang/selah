import { afterEach, expect, test, vi } from "vitest";
import { musicWorkReader } from "./library";

const respond = (status: number, body: unknown, type = "application/json") =>
  vi.stubGlobal(
    "fetch",
    vi.fn(() =>
      Promise.resolve(
        new Response(JSON.stringify(body), {
          status,
          headers: { "content-type": type },
        }),
      ),
    ),
  );

afterEach(() => vi.unstubAllGlobals());

test("reads a page and sends the cursor", async () => {
  respond(200, {
    items: [{ id: "w1", title: "Amazing Grace", version_count: 2 }],
    next_cursor: "w1",
  });

  const result = await musicWorkReader("http://selah.test").list("w0");

  expect(result).toEqual({
    ok: true,
    value: {
      items: [{ id: "w1", title: "Amazing Grace", versionCount: 2 }],
      nextCursor: "w1",
    },
  });
  const [request] = vi.mocked(fetch).mock.calls[0] as [Request];
  expect(request.url).toBe("http://selah.test/api/v1/music-works?cursor=w0");
});

test.each([
  [401, "unauthenticated"],
  [422, "invalid"],
  [503, "unavailable"],
  [500, "unexpected"],
])("turns a %i problem into an %s error", async (status, kind) => {
  respond(
    status,
    { type: "/problems/x", title: "x", status, request_id: "r1" },
    "application/problem+json",
  );

  expect(await musicWorkReader("http://selah.test").list(null)).toEqual({
    ok: false,
    error: { kind, requestId: "r1" },
  });
});

test("returns an unavailable error when the request fails", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.reject(new TypeError("Failed to fetch"))),
  );

  expect(await musicWorkReader("http://selah.test").list(null)).toEqual({
    ok: false,
    error: { kind: "unavailable" },
  });
});
