import { afterEach, expect, test, vi } from "vitest";
import { musicWorkReader, musicWorkWriter } from "./library";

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
    items: [
      { id: "w1", title: "Amazing Grace", version_count: 2, revision: 1 },
    ],
    next_cursor: "w1",
  });

  const result = await musicWorkReader("http://selah.test").list("w0");

  expect(result).toEqual({
    ok: true,
    value: {
      items: [
        { id: "w1", title: "Amazing Grace", versionCount: 2, revision: 1 },
      ],
      nextCursor: "w1",
    },
  });
  const [request] = vi.mocked(fetch).mock.calls[0] as [Request];
  expect(request.url).toBe("http://selah.test/api/v1/music-works?cursor=w0");
});

const details = {
  subtitle: "奇異恩典",
  year: 1779,
  background: "John Newton\n\nOlney",
  interpretation: null,
};

test("reads one work with its details by its ID", async () => {
  respond(200, {
    id: "w1",
    title: "Grace",
    version_count: 1,
    revision: 3,
    ...details,
  });

  const result = await musicWorkReader("http://selah.test").get("w1");

  expect(result).toEqual({
    ok: true,
    value: {
      id: "w1",
      title: "Grace",
      versionCount: 1,
      revision: 3,
      ...details,
    },
  });
  const [request] = vi.mocked(fetch).mock.calls[0] as [Request];
  expect(request.url).toBe("http://selah.test/api/v1/music-works/w1");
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

const item = { id: "w1", title: "Grace", version_count: 1, revision: 2 };
const work = { id: "w1", title: "Grace", versionCount: 1, revision: 2 };
const sent = () => vi.mocked(fetch).mock.calls[0]?.[0] as Request;

test("creates a work with the idempotency key", async () => {
  respond(201, item);

  const result = await musicWorkWriter("http://selah.test").create(
    "Grace",
    "k1",
  );

  expect(result).toEqual({ ok: true, value: work });
  expect(sent().method).toBe("POST");
  expect(sent().headers.get("Idempotency-Key")).toBe("k1");
  expect(await sent().json()).toEqual({ title: "Grace" });
});

test("updates a work by a merge patch at its revision", async () => {
  respond(200, { ...item, ...details });

  const result = await musicWorkWriter("http://selah.test").update(
    { id: "w1", revision: 1 },
    { title: "Grace", ...details },
  );

  expect(result).toEqual({ ok: true, value: { ...work, ...details } });
  expect(sent().method).toBe("PATCH");
  expect(sent().url).toBe("http://selah.test/api/v1/music-works/w1");
  expect(sent().headers.get("If-Match")).toBe('"1"');
  expect(sent().headers.get("Content-Type")).toBe(
    "application/merge-patch+json",
  );
  expect(await sent().json()).toEqual({ title: "Grace", ...details });
});

test.each([
  [403, "forbidden"],
  [412, "conflict"],
])("turns a %i problem from a write into a %s error", async (status, kind) => {
  respond(
    status,
    { type: "/problems/x", title: "x", status, request_id: "r1" },
    "application/problem+json",
  );

  expect(
    await musicWorkWriter("http://selah.test").update(
      { id: "w1", revision: 1 },
      { title: "Grace" },
    ),
  ).toEqual({ ok: false, error: { kind, requestId: "r1" } });
});

test("returns an unavailable error when a write fails", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.reject(new TypeError("Failed to fetch"))),
  );

  expect(
    await musicWorkWriter("http://selah.test").create("Grace", "k1"),
  ).toEqual({ ok: false, error: { kind: "unavailable" } });
});
