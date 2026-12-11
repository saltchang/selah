import { afterEach, expect, test, vi } from "vitest";
import {
  scoreFileContentUrl,
  scoreFileReader,
  scoreFileWriter,
} from "./scoreFile";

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

const item = { id: "f1", score_type: "staff", format: "pdf", size: 1867 };
const scoreFile = { id: "f1", scoreType: "staff", format: "pdf", size: 1867 };

test("reads the versions of a work with their score files", async () => {
  respond(200, {
    items: [{ id: "v1", catalog_number: 7, score_files: [item] }],
  });

  const result = await scoreFileReader("http://selah.test").versions("w1");

  expect(result).toEqual({
    ok: true,
    value: [{ id: "v1", catalogNumber: 7, scoreFiles: [scoreFile] }],
  });
  const [request] = vi.mocked(fetch).mock.calls[0] as [Request];
  expect(request.url).toBe("http://selah.test/api/v1/music-works/w1/versions");
});

test("turns a 404 problem on the versions into a notFound error", async () => {
  respond(404, { request_id: "r1" });

  expect(await scoreFileReader("http://selah.test").versions("w1")).toEqual({
    ok: false,
    error: { kind: "notFound", requestId: "r1" },
  });
});

test("sends the file's bytes as a PDF to the version and score type", async () => {
  respond(200, item);
  const content = new Blob(["%PDF-1.7"]);

  const result = await scoreFileWriter("http://selah.test").upload(
    "v1",
    "staff",
    content,
  );

  expect(result).toEqual({ ok: true, value: scoreFile });
  const [request] = vi.mocked(fetch).mock.calls[0] as [Request];
  expect(request.method).toBe("PUT");
  expect(request.url).toBe(
    "http://selah.test/api/v1/versions/v1/score-files/staff",
  );
  expect(request.headers.get("content-type")).toBe("application/pdf");
  expect(await request.text()).toBe("%PDF-1.7");
});

test.each([
  [413, "invalid"],
  [422, "invalid"],
  [403, "forbidden"],
  [503, "unavailable"],
])(
  "turns a %i problem on the upload into an %s error",
  async (status, kind) => {
    respond(status, { request_id: "r1" });

    const result = await scoreFileWriter("http://selah.test").upload(
      "v1",
      "lead",
      new Blob(["x"]),
    );

    expect(result).toEqual({ ok: false, error: { kind, requestId: "r1" } });
  },
);

test.each([
  ["versions", () => scoreFileReader("http://selah.test").versions("w1")],
  [
    "upload",
    () =>
      scoreFileWriter("http://selah.test").upload("v1", "staff", new Blob()),
  ],
])("a %s request that cannot reach selah is unavailable", async (_, call) => {
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.reject(new TypeError("down"))),
  );

  expect(await call()).toEqual({ ok: false, error: { kind: "unavailable" } });
});

test("the content URL of a score file is under the API", () => {
  expect(scoreFileContentUrl("http://selah.test", "f1")).toBe(
    "http://selah.test/api/v1/score-files/f1/content",
  );
});
