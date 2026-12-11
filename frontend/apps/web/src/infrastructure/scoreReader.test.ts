import { beforeEach, expect, test, vi } from "vitest";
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

const bytes = new Uint8Array([37, 80, 68, 70]).buffer;
const content = vi.fn((_fileId: string) =>
  Promise.resolve({ ok: true as const, value: bytes }),
);

const read = () => pdfScoreReader(content)("f1", (n) => `Page ${n}`);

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
  expect(content).toHaveBeenCalledWith("f1");
  expect(pdfjs.getDocument).toHaveBeenCalledWith({
    data: new Uint8Array(bytes),
    wasmUrl: "/pdfjs/",
  });
});

test("gives the error of a score file that does not load", async () => {
  content.mockResolvedValueOnce({
    ok: false,
    error: { kind: "unavailable" },
  } as never);

  expect(await read()).toEqual({ ok: false, error: { kind: "unavailable" } });
  expect(pdfjs.getDocument).not.toHaveBeenCalled();
});

test("a score file that PDF.js cannot read is unexpected", async () => {
  pdfjs.getDocument.mockReturnValue({
    promise: Promise.reject(new Error("Invalid PDF structure.")),
  });

  expect(await read()).toEqual({ ok: false, error: { kind: "unexpected" } });
});
