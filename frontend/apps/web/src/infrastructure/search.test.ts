import { afterEach, expect, test, vi } from "vitest";
import { searchReader } from "./search";

const respond = (status: number, body: unknown) =>
  vi.stubGlobal(
    "fetch",
    vi.fn(() =>
      Promise.resolve(
        new Response(JSON.stringify(body), {
          status,
          headers: { "content-type": "application/json" },
        }),
      ),
    ),
  );

afterEach(() => vi.unstubAllGlobals());

const sentUrl = () =>
  new URL((vi.mocked(fetch).mock.calls[0]![0] as Request).url);

test("reads a page of hits with the text as it is", async () => {
  respond(200, {
    themes: [{ id: "t1", name: "Grace" }],
    people: [{ id: "p1", name: "John Newton" }],
    items: [
      {
        music_work: { id: "w1", title: "Grace", subtitle: null },
        versions: [
          {
            id: "v1",
            catalog_number: 7,
            kind: "recording",
            language: "en",
            key: "Bb",
            lyrics_excerpt: "…a line of the lyrics",
          },
        ],
      },
    ],
    next_cursor: "c2",
  });

  expect(
    await searchReader("http://selah.test").search(`100% "a_b" \\ &`, "c1"),
  ).toEqual({
    ok: true,
    value: {
      themes: [{ id: "t1", name: "Grace" }],
      people: [{ id: "p1", name: "John Newton" }],
      items: [
        {
          work: { id: "w1", title: "Grace", subtitle: null },
          versions: [
            {
              id: "v1",
              catalogNumber: 7,
              kind: "recording",
              language: "en",
              key: "Bb",
              lyricsExcerpt: "…a line of the lyrics",
            },
          ],
        },
      ],
      nextCursor: "c2",
    },
  });
  expect(sentUrl().pathname).toBe("/api/v1/search");
  expect(Object.fromEntries(sentUrl().searchParams)).toEqual({
    q: `100% "a_b" \\ &`,
    cursor: "c1",
  });
});

test("sends no cursor for the first page, and reports a text that is too long", async () => {
  respond(422, { request_id: "r1" });

  expect(
    await searchReader("http://selah.test").search("a".repeat(201), null),
  ).toEqual({ ok: false, error: { kind: "invalid", requestId: "r1" } });
  expect(sentUrl().searchParams.has("cursor")).toBe(false);
});

test("finds no theme and no person on a server that sends none", async () => {
  respond(200, { items: [], next_cursor: null });

  expect(await searchReader("http://selah.test").search("grace", null)).toEqual(
    {
      ok: true,
      value: { themes: [], people: [], items: [], nextCursor: null },
    },
  );
});

test("reads the suggestions of each kind for the text as it is", async () => {
  respond(200, {
    music_works: [
      { id: "w1", title: "Grace", subtitle: null, catalog_number: 7 },
    ],
    people: [{ id: "p1", name: "John Newton" }],
    themes: [{ id: "t1", name: "Grace" }],
    lyrics: [
      {
        version_id: "v1",
        title: "Dawn",
        catalog_number: 8,
        language: "en",
        lyrics_excerpt: "…a line of the lyrics",
      },
    ],
  });

  expect(
    await searchReader("http://selah.test").suggest(`100% "a_b" \\ &`),
  ).toEqual({
    ok: true,
    value: {
      works: [{ id: "w1", title: "Grace", subtitle: null, catalogNumber: 7 }],
      people: [{ id: "p1", name: "John Newton" }],
      themes: [{ id: "t1", name: "Grace" }],
      lyrics: [
        {
          versionId: "v1",
          title: "Dawn",
          catalogNumber: 8,
          language: "en",
          excerpt: "…a line of the lyrics",
        },
      ],
    },
  });
  expect(sentUrl().pathname).toBe("/api/v1/search/suggestions");
  expect(Object.fromEntries(sentUrl().searchParams)).toEqual({
    q: `100% "a_b" \\ &`,
  });
});
