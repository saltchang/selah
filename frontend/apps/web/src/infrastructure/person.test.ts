import { afterEach, expect, test, vi } from "vitest";
import { personGateway } from "./person";

const respond = (status: number, body: unknown) =>
  vi.stubGlobal(
    "fetch",
    vi.fn(() =>
      Promise.resolve(
        new Response(status === 204 ? null : JSON.stringify(body), {
          status,
          headers: { "content-type": "application/json" },
        }),
      ),
    ),
  );

const gateway = () => personGateway("http://selah.test");

const sent = () => vi.mocked(fetch).mock.calls[0]![0] as Request;
const line = () =>
  `${sent().method} ${sent().url.replace("http://selah.test/api/v1", "")}`;

const john = { id: "p1", name: "John Newton", revision: 3 };
const work = { kind: "musicWork", id: "w1" } as const;
const version = { kind: "version", id: "v1" } as const;

afterEach(() => vi.unstubAllGlobals());

test("finds people by a part of their name", async () => {
  respond(200, { items: [{ id: "p1", name: "John Newton" }] });

  expect(await gateway().find("John & N")).toEqual({
    ok: true,
    value: [{ id: "p1", name: "John Newton" }],
  });
  expect(new URL(sent().url).searchParams.get("q")).toBe("John & N");
});

test("reads one person by their ID", async () => {
  respond(200, john);

  expect(await gateway().get("p1")).toEqual({ ok: true, value: john });
  expect(line()).toBe("GET /people/p1");
});

test("creates a person with the idempotency key", async () => {
  respond(201, john);

  expect(await gateway().create("John Newton", "k1")).toEqual({
    ok: true,
    value: john,
  });
  expect(line()).toBe("POST /people");
  expect(sent().headers.get("Idempotency-Key")).toBe("k1");
  expect(await sent().json()).toEqual({ name: "John Newton" });
});

test("renames a person at their revision, and reports a conflict", async () => {
  respond(412, { request_id: "r1" });

  expect(await gateway().update(john, { name: "J. Newton" })).toEqual({
    ok: false,
    error: { kind: "conflict", requestId: "r1" },
  });
  expect(line()).toBe("PATCH /people/p1");
  expect(sent().headers.get("If-Match")).toBe('"3"');
  expect(sent().headers.get("Content-Type")).toBe(
    "application/merge-patch+json",
  );
  expect(await sent().json()).toEqual({ name: "J. Newton" });
});

test("reads a page of the works and versions that credit a person", async () => {
  const music_work = { id: "w1", title: "Grace" };
  respond(200, {
    items: [
      { role: "lyricist", music_work, version: null },
      {
        role: "translator",
        music_work,
        version: {
          id: "v1",
          catalog_number: 7,
          kind: "translation",
          language: "nan",
        },
      },
    ],
    next_cursor: "c2",
  });

  expect(await gateway().creditsOf("p1", "c1")).toEqual({
    ok: true,
    value: {
      items: [
        { role: "lyricist", work: music_work, version: null },
        {
          role: "translator",
          work: music_work,
          version: {
            id: "v1",
            catalogNumber: 7,
            kind: "translation",
            language: "nan",
          },
        },
      ],
      nextCursor: "c2",
    },
  });
  expect(line()).toBe("GET /people/p1/credits?cursor=c1");
});

test("sends no cursor for the first page of a person's credits", async () => {
  respond(200, { items: [], next_cursor: null });

  await gateway().creditsOf("p1", null);

  expect(line()).toBe("GET /people/p1/credits");
});

test.each([
  [work, "lyricist", "/music-works/w1/credits"],
  [version, "arranger", "/versions/v1/credits"],
] as const)(
  "reads, adds and removes the credits of %j",
  async (target, role, path) => {
    const items = [{ role, person: { id: "p1", name: "John Newton" } }];
    respond(200, { items });
    expect(await gateway().credits(target)).toEqual({ ok: true, value: items });
    expect(line()).toBe(`GET ${path}`);

    respond(204, null);
    const done = { ok: true, value: null };
    expect(await gateway().addCredit(target, role, "p1")).toEqual(done);
    expect(line()).toBe(`PUT ${path}/${role}/p1`);

    respond(204, null);
    expect(await gateway().removeCredit(target, role, "p1")).toEqual(done);
    expect(line()).toBe(`DELETE ${path}/${role}/p1`);
  },
);
