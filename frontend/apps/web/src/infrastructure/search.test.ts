import { noFilters, searchFor } from "@selah/core/domain/search";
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
    await searchReader("http://selah.test").search(
      searchFor(`100% "a_b" \\ &`),
      "c1",
    ),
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
    await searchReader("http://selah.test").search(
      searchFor("a".repeat(201)),
      null,
    ),
  ).toEqual({ ok: false, error: { kind: "invalid", requestId: "r1" } });
  expect(sentUrl().searchParams.has("cursor")).toBe(false);
});

test("finds no theme and no person on a server that sends none", async () => {
  respond(200, { items: [], next_cursor: null });

  expect(
    await searchReader("http://selah.test").search(searchFor("grace"), null),
  ).toEqual({
    ok: true,
    value: { themes: [], people: [], items: [], nextCursor: null },
  });
});

test("sends each filter that has a value, and a parameter for each value of a list", async () => {
  respond(200, { items: [], next_cursor: null });
  const { search } = searchReader("http://selah.test");

  await search(
    {
      text: "",
      type: null,
      filters: {
        keys: ["Eb", "F#m"],
        timeSignatures: ["6/8"],
        languages: ["zh-Hant"],
        themes: ["恩典, 救恩"],
        scoreTypes: ["chord"],
        bpm: { min: 60, max: 90 },
      },
    },
    null,
  );
  expect([...sentUrl().searchParams]).toEqual([
    ["key", "Eb"],
    ["key", "F#m"],
    ["time_signature", "6/8"],
    ["language", "zh-Hant"],
    ["theme", "恩典, 救恩"],
    ["score_type", "chord"],
    ["min_bpm", "60"],
    ["max_bpm", "90"],
  ]);
});

test("sends the type, and only the end of the beats per minute that is there", async () => {
  respond(200, { items: [], next_cursor: null });

  await searchReader("http://selah.test").search(
    {
      text: "grace",
      type: "lyrics",
      filters: { ...noFilters, bpm: { min: null, max: 90 } },
    },
    null,
  );
  expect([...sentUrl().searchParams]).toEqual([
    ["q", "grace"],
    ["type", "lyrics"],
    ["max_bpm", "90"],
  ]);
});

test("reads the values to filter by", async () => {
  respond(200, {
    keys: ["D"],
    bpm: { min: 60, max: 90 },
    time_signatures: ["6/8"],
    languages: ["nan"],
    themes: ["恩典"],
    score_types: ["staff"],
  });

  expect(await searchReader("http://selah.test").filters()).toEqual({
    ok: true,
    value: {
      keys: ["D"],
      bpm: { min: 60, max: 90 },
      timeSignatures: ["6/8"],
      languages: ["nan"],
      themes: ["恩典"],
      scoreTypes: ["staff"],
    },
  });
  expect(sentUrl().pathname).toBe("/api/v1/search/filters");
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
