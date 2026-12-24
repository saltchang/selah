import type { Version } from "@selah/core/domain/version";
import { afterEach, expect, test, vi } from "vitest";
import { versionReader, versionWriter } from "./version";

const respond = (status: number, body: unknown) =>
  vi.stubGlobal(
    "fetch",
    vi.fn(() =>
      Promise.resolve(
        new Response(JSON.stringify(body), {
          status,
          headers: {
            "content-type":
              status < 400 ? "application/json" : "application/problem+json",
          },
        }),
      ),
    ),
  );

afterEach(() => vi.unstubAllGlobals());

const sent = () => vi.mocked(fetch).mock.calls[0]?.[0] as Request;

const item = {
  id: "v1",
  catalog_number: 7,
  kind: "recording",
  language: "zh-Hant",
  key: "Bb",
  time_signature: "6/8",
  bpm: 72,
  copyright: "Public domain",
  lyrics: [{ kind: "tag", label: "T", text: "One line" }],
  revision: 3,
  music_work: { id: "w1", title: "Grace", version_count: 2, revision: 5 },
  score_files: [{ id: "f1", score_type: "staff", format: "pdf", size: 10 }],
};
const record = {
  work: { id: "w1", title: "Grace", versionCount: 2, revision: 5 },
  version: {
    id: "v1",
    catalogNumber: 7,
    kind: "recording",
    language: "zh-Hant",
    key: "Bb",
    timeSignature: "6/8",
    bpm: 72,
    copyright: "Public domain",
    lyrics: [{ kind: "tag", label: "T", text: "One line" }],
    revision: 3,
    scoreFiles: [{ id: "f1", scoreType: "staff", format: "pdf", size: 10 }],
  },
};

test("reads one version with its work by its ID", async () => {
  respond(200, item);

  expect(await versionReader("http://selah.test").get("v1")).toEqual({
    ok: true,
    value: record,
  });
  expect(sent().url).toBe("http://selah.test/api/v1/versions/v1");
});

test("updates a version by a merge patch at its revision", async () => {
  respond(200, item);

  const result = await versionWriter("http://selah.test").update(
    { id: "v1", revision: 2 },
    { catalogNumber: 7, timeSignature: "6/8", key: null },
  );

  expect(result).toEqual({ ok: true, value: record });
  expect(sent().method).toBe("PATCH");
  expect(sent().url).toBe("http://selah.test/api/v1/versions/v1");
  expect(sent().headers.get("If-Match")).toBe('"2"');
  expect(sent().headers.get("Content-Type")).toBe(
    "application/merge-patch+json",
  );
  expect(await sent().json()).toEqual({
    catalog_number: 7,
    time_signature: "6/8",
    key: null,
  });
});

test("reads a version of a server from before lyrics, and sends the lyrics as a list", async () => {
  const { lyrics, ...old } = item;
  respond(200, old);

  expect(await versionReader("http://selah.test").get("v1")).toMatchObject({
    value: { version: { lyrics: [] } },
  });

  respond(200, item);
  await versionWriter("http://selah.test").update(
    { id: "v1", revision: 2 },
    { lyrics: record.version.lyrics as Version["lyrics"] },
  );
  expect(await sent().json()).toEqual({ lyrics });
});

test("sends no field that the change leaves out", async () => {
  respond(200, item);

  await versionWriter("http://selah.test").update(
    { id: "v1", revision: 2 },
    { bpm: 80 },
  );

  expect(await sent().json()).toEqual({ bpm: 80 });
});

test.each([
  [403, undefined, "forbidden"],
  [404, undefined, "notFound"],
  [412, undefined, "conflict"],
  [422, [{ pointer: "/key", code: "invalid" }], "invalid"],
  [422, [{ pointer: "/catalog_number", code: "taken" }], "catalogNumberTaken"],
])(
  "turns a %i problem with the errors %j into a %s error",
  async (status, errors: readonly Readonly<object>[] | undefined, kind) => {
    respond(status, { request_id: "r1", errors });

    expect(
      await versionWriter("http://selah.test").update(
        { id: "v1", revision: 1 },
        { bpm: 80 },
      ),
    ).toEqual({ ok: false, error: { kind, requestId: "r1" } });
  },
);

test("deletes a version by its ID", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.resolve(new Response(null, { status: 204 }))),
  );

  expect(await versionWriter("http://selah.test").delete("v1")).toEqual({
    ok: true,
    value: null,
  });
  expect(sent().method).toBe("DELETE");
  expect(sent().url).toBe("http://selah.test/api/v1/versions/v1");
});

test("creates a version of a work with its catalog number and the idempotency key", async () => {
  respond(201, item);
  const {
    id: _,
    revision: _revision,
    scoreFiles: _files,
    ...fields
  } = record.version as Version;

  const result = await versionWriter("http://selah.test").create(
    "w1",
    fields,
    "k1",
  );

  expect(result).toEqual({ ok: true, value: record });
  expect(sent().method).toBe("POST");
  expect(sent().url).toBe("http://selah.test/api/v1/music-works/w1/versions");
  expect(sent().headers.get("Idempotency-Key")).toBe("k1");
  expect(await sent().json()).toEqual({
    catalog_number: 7,
    kind: "recording",
    language: "zh-Hant",
    key: "Bb",
    time_signature: "6/8",
    bpm: 72,
    copyright: "Public domain",
    lyrics: [{ kind: "tag", label: "T", text: "One line" }],
  });
});
