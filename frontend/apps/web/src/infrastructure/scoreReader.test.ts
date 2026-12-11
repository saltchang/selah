import { beforeEach, expect, test, vi } from "vitest";
import type { AppErrorKind } from "@selah/core/application/result";
import { pdfScoreReader } from "./scoreReader";

const pdfjs = vi.hoisted(() => ({
  GlobalWorkerOptions: { workerSrc: "" },
  getDocument: vi.fn(),
}));
vi.mock("pdfjs-dist", () => pdfjs);

const page = {
  getViewport: ({ scale }: Readonly<{ scale: number }>) => ({
    width: 100 * scale,
    height: 200 * scale,
  }),
  render: () => ({ promise: Promise.resolve() }),
};

beforeEach(() => pdfjs.getDocument.mockReset());

const read = () =>
  pdfScoreReader("http://selah.test")("f1", (n) => `Page ${n}`);

const attributes =
  (name: string) => (canvas: Readonly<Pick<Element, "getAttribute">>) =>
    canvas.getAttribute(name);

test("draws every page of the score file into a canvas", async () => {
  pdfjs.getDocument.mockReturnValue({
    promise: Promise.resolve({ numPages: 2, getPage: () => page }),
  });

  const result = await read();

  const canvases = result.ok ? result.value : [];
  expect(canvases.map(attributes("aria-label"))).toEqual(["Page 1", "Page 2"]);
  expect(canvases.map(attributes("role"))).toEqual(["img", "img"]);
  expect([canvases[0]?.width, canvases[0]?.height]).toEqual([150, 300]);
  expect(pdfjs.getDocument).toHaveBeenCalledWith({
    url: "http://selah.test/api/v1/score-files/f1/content",
    wasmUrl: "/pdfjs/",
  });
});

test.each<[unknown, AppErrorKind]>([
  [{ status: 401 }, "unauthenticated"],
  [{ status: 503 }, "unavailable"],
  [{ status: 0 }, "unavailable"],
  [new Error("Invalid PDF structure."), "unexpected"],
])("a score file that fails to load with %o gives %s", async (error, kind) => {
  pdfjs.getDocument.mockReturnValue({ promise: Promise.reject(error) });

  expect(await read()).toEqual({ ok: false, error: { kind } });
});
