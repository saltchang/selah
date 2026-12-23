import { afterEach, expect, test, vi } from "vitest";
import { workLinkReader, workLinkWriter } from "./link";

const respond = (status: number, body: unknown) =>
  vi.stubGlobal(
    "fetch",
    vi.fn(() =>
      Promise.resolve(
        new Response(body === null ? null : JSON.stringify(body), {
          status,
          headers: { "content-type": "application/json" },
        }),
      ),
    ),
  );

afterEach(() => vi.unstubAllGlobals());

const sent = async () => {
  const request = vi.mocked(fetch).mock.calls[0]![0] as Request;
  const { pathname, search } = new URL(request.url);
  const text = await request.text();
  return [
    request.method,
    `${pathname}${search}`,
    ...(text === "" ? [] : [JSON.parse(text) as unknown]),
  ];
};

// The client keeps the `fetch` of the time it is created.
const reader = () => workLinkReader("http://selah.test");
const writer = () => workLinkWriter("http://selah.test");
const works = "/api/v1/music-works";
const theme = { id: "t1", name: "恩典" };
const related = { id: "w2", title: "Grace", subtitle: null };
const passage = {
  book: "EPH",
  startChapter: 2,
  startVerse: 8,
  endChapter: 2,
  endVerse: 9,
} as const;
const passageBody = {
  book: "EPH",
  start_chapter: 2,
  start_verse: 8,
  end_chapter: 2,
  end_verse: 9,
};

test("reads every theme, and the themes of a work", async () => {
  respond(200, { items: [theme] });
  expect(await reader().themes()).toEqual({ ok: true, value: [theme] });
  expect(await sent()).toEqual(["GET", "/api/v1/themes"]);

  respond(200, { items: [theme] });
  expect(await reader().themesOf("w1")).toEqual({ ok: true, value: [theme] });
  expect(await sent()).toEqual(["GET", `${works}/w1/themes`]);
});

test("reads a page of the works with a theme", async () => {
  respond(200, {
    items: [{ id: "w1", title: "Grace", version_count: 2, revision: 1 }],
    next_cursor: "w1",
  });

  expect(await reader().worksWithTheme("a&b", "w0")).toEqual({
    ok: true,
    value: {
      items: [{ id: "w1", title: "Grace", versionCount: 2, revision: 1 }],
      nextCursor: "w1",
    },
  });
  expect(await sent()).toEqual(["GET", `${works}?theme=a%26b&cursor=w0`]);
});

test("reads the scripture references and the related works of a work", async () => {
  respond(200, { items: [{ id: "r1", ...passageBody }] });
  expect(await reader().referencesOf("w1")).toEqual({
    ok: true,
    value: [{ id: "r1", ...passage }],
  });
  expect(await sent()).toEqual(["GET", `${works}/w1/scripture-references`]);

  respond(200, { items: [related] });
  expect(await reader().relatedTo("w1")).toEqual({
    ok: true,
    value: [related],
  });
  expect(await sent()).toEqual(["GET", `${works}/w1/related-works`]);
});

test("adds a theme, a scripture reference and a related work", async () => {
  respond(201, theme);
  expect(await writer().addTheme("w1", "恩典")).toEqual({
    ok: true,
    value: theme,
  });
  expect(await sent()).toEqual([
    "POST",
    `${works}/w1/themes`,
    { name: "恩典" },
  ]);

  respond(201, { id: "r1", ...passageBody });
  expect(await writer().addReference("w1", passage)).toEqual({
    ok: true,
    value: { id: "r1", ...passage },
  });
  expect(await sent()).toEqual([
    "POST",
    `${works}/w1/scripture-references`,
    passageBody,
  ]);

  respond(201, related);
  expect(await writer().relate("w1", "w2")).toEqual({
    ok: true,
    value: related,
  });
  expect(await sent()).toEqual([
    "POST",
    `${works}/w1/related-works`,
    { music_work_id: "w2" },
  ]);
});

test.each([
  ["themes/t1", () => writer().removeTheme("w1", "t1")],
  ["scripture-references/r1", () => writer().removeReference("w1", "r1")],
  ["related-works/w2", () => writer().unrelate("w1", "w2")],
])("removes %s", async (path, remove) => {
  respond(204, null);
  expect(await remove()).toEqual({ ok: true, value: null });
  expect(await sent()).toEqual(["DELETE", `${works}/w1/${path}`]);
});

test("reports that the member may not change the work", async () => {
  respond(403, { request_id: "r1" });
  expect(await writer().addTheme("w1", "恩典")).toEqual({
    ok: false,
    error: { kind: "forbidden", requestId: "r1" },
  });
});
