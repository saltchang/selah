import type { ScoreFileSource } from "@selah/core/application/offline";
import type { Result } from "@selah/core/application/result";
import type {
  PageDrawing,
  ScoreDocument,
} from "@selah/core/application/scoreFile";
import type { PDFPageProxy } from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

type Page = Readonly<Pick<PDFPageProxy, "getViewport" | "render">>;

// shortcut: Safari draws nothing on a larger canvas, so a large page at the largest zoom is less sharp; draw the part
// on view alone when members need more: https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/canvas#maximum_canvas_size
const maxCanvasPixels = 16_777_216;

const drawPage = (
  page: Page,
  width: number,
): PageDrawing<HTMLCanvasElement> => {
  const size = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({
    scale: Math.min(
      width / size.width,
      Math.sqrt(maxCanvasPixels / (size.width * size.height)),
    ),
  });
  const canvas = document.createElement("canvas");
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  const task = page.render({ canvas, viewport });
  let isCancelled = false;
  return {
    drawn: task.promise.then(
      () => (isCancelled ? null : canvas),
      (error: unknown) => {
        if (isCancelled) return null;
        throw error;
      },
    ),
    cancel: () => {
      isCancelled = true;
      task.cancel();
    },
  };
};

/**
 * Opens a PDF score file from the bytes that `content` reads. PDF.js loads only when a member opens a score file, so
 * the first page does not load it.
 */
export const pdfScoreReader =
  (
    content: (
      fileId: string,
      first?: ScoreFileSource,
    ) => Promise<Result<Readonly<ArrayBuffer>>>,
  ) =>
  async (
    fileId: string,
    first?: ScoreFileSource,
  ): Promise<Result<ScoreDocument<HTMLCanvasElement>>> => {
    const bytes = await content(fileId, first);
    if (!bytes.ok) return bytes;
    try {
      const pdfjs = await import("pdfjs-dist");
      pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
      const task = pdfjs.getDocument({
        data: new Uint8Array(bytes.value),
        wasmUrl: "/pdfjs/",
      });
      const pdf = await task.promise;
      const pages = await Promise.all(
        Array.from({ length: pdf.numPages }, (_, index) =>
          pdf.getPage(index + 1),
        ),
      );
      return {
        ok: true,
        value: {
          pages: pages.map((page: Page) => {
            const { width, height } = page.getViewport({ scale: 1 });
            return { width, height };
          }),
          draw: (index, width) => drawPage(pages[index]!, width),
          close: () => void task.destroy(),
        },
      };
    } catch {
      return { ok: false, error: { kind: "unexpected" } };
    }
  };
