import type { ScoreFileSource } from "@selah/core/application/offline";
import { beforeEach, expect, test, vi } from "vitest";
import { pdfScoreReader } from "./scoreReader";

const pdfjs = vi.hoisted(() => ({
  GlobalWorkerOptions: { workerSrc: "" },
  getDocument: vi.fn(),
}));
vi.mock("pdfjs-dist", () => pdfjs);

const render = vi.fn();
const cancel = vi.fn();
const destroy = vi.fn();
const page = {
  getViewport: ({ scale }: Readonly<{ scale: number }>) => ({
    width: 100 * scale,
    height: 200 * scale,
  }),
  render,
};

const bytes = new Uint8Array([37, 80, 68, 70]).buffer;
const content = vi.fn((_fileId: string, _first?: ScoreFileSource) =>
  Promise.resolve({ ok: true as const, value: bytes }),
);

beforeEach(() => {
  vi.clearAllMocks();
  render.mockReturnValue({ promise: Promise.resolve(), cancel });
  pdfjs.getDocument.mockReturnValue({
    promise: Promise.resolve({
      numPages: 2,
      getPage: () => Promise.resolve(page),
    }),
    destroy,
  });
});

const open = async () => {
  const result = await pdfScoreReader(content)("f1");
  if (!result.ok) throw new Error(result.error.kind);
  return result.value;
};

test("opens a PDF score file with the size of each page", async () => {
  const score = await open();

  expect(score.pages).toEqual([
    { width: 100, height: 200 },
    { width: 100, height: 200 },
  ]);
  expect(content).toHaveBeenCalledWith("f1", undefined);
  expect(pdfjs.getDocument).toHaveBeenCalledWith({
    data: new Uint8Array(bytes),
    wasmUrl: "/pdfjs/",
  });
  expect(render).not.toHaveBeenCalled();
});

test("draws a page as wide as the screen shows it", async () => {
  const canvas = await (await open()).draw(1, 750).drawn;

  expect([canvas?.width, canvas?.height]).toEqual([750, 1500]);
});

test("draws no more pixels than a canvas can hold", async () => {
  const canvas = await (await open()).draw(0, 10_000).drawn;

  const pixels = (canvas?.width ?? 0) * (canvas?.height ?? 0);
  expect(pixels).toBeLessThanOrEqual(16_777_216);
  expect(pixels).toBeGreaterThan(16_000_000);
});

test("stops a drawing that the screen no longer needs", async () => {
  const drawing = Promise.withResolvers<void>();
  cancel.mockImplementation(() => drawing.reject(new Error("cancelled")));
  render.mockReturnValue({ promise: drawing.promise, cancel });
  const score = await open();

  const { drawn, cancel: stop } = score.draw(0, 100);
  stop();

  expect(await drawn).toBeNull();
});

test("rejects a page that PDF.js cannot draw", async () => {
  const promise = Promise.reject(new Error("Invalid image."));
  render.mockReturnValue({ promise, cancel });

  await expect((await open()).draw(0, 100).drawn).rejects.toThrow(
    "Invalid image.",
  );
});

test("frees the file once it closes", async () => {
  (await open()).close();

  expect(destroy).toHaveBeenCalled();
});

test("gives the error of a score file that does not load", async () => {
  content.mockResolvedValueOnce({
    ok: false,
    error: { kind: "unavailable" },
  } as never);

  expect(await pdfScoreReader(content)("f1")).toEqual({
    ok: false,
    error: { kind: "unavailable" },
  });
  expect(pdfjs.getDocument).not.toHaveBeenCalled();
});

test("a score file that PDF.js cannot read is unexpected", async () => {
  pdfjs.getDocument.mockReturnValue({
    promise: Promise.reject(new Error("Invalid PDF structure.")),
  });

  expect(await pdfScoreReader(content)("f1")).toEqual({
    ok: false,
    error: { kind: "unexpected" },
  });
});
