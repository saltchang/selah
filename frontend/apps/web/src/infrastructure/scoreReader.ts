import type { ScoreFileContent } from "@selah/core/application/offline";
import type { Result } from "@selah/core/application/result";
import type { PDFPageProxy } from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

const drawPage = async (
  getPage: (number: number) => Promise<PDFPageProxy>,
  number: number,
  label: (page: number) => string,
): Promise<HTMLCanvasElement> => {
  const page = await getPage(number);
  const viewport = page.getViewport({ scale: 1.5 });
  const canvas = document.createElement("canvas");
  canvas.width = viewport.width;
  canvas.height = viewport.height;
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", label(number));
  await page.render({ canvas, viewport }).promise;
  return canvas;
};

/**
 * Draws each page of a PDF score file into a canvas, from the bytes that `content` reads: from the server, or from
 * the offline storage. PDF.js loads only when a member opens a score file, so the first page does not load it.
 */
export const pdfScoreReader =
  (content: ScoreFileContent<Readonly<ArrayBuffer>>) =>
  async (
    fileId: string,
    label: (page: number) => string,
  ): Promise<Result<readonly HTMLCanvasElement[]>> => {
    const bytes = await content(fileId);
    if (!bytes.ok) return bytes;
    try {
      const pdfjs = await import("pdfjs-dist");
      pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
      const pdf = await pdfjs.getDocument({
        data: new Uint8Array(bytes.value),
        wasmUrl: "/pdfjs/",
      }).promise;
      // shortcut: draws every page at once; the serve mode issue draws the pages near the current one instead.
      const pages = await Promise.all(
        Array.from({ length: pdf.numPages }, (_, index) =>
          drawPage((number) => pdf.getPage(number), index + 1, label),
        ),
      );
      return { ok: true, value: pages };
    } catch {
      return { ok: false, error: { kind: "unexpected" } };
    }
  };
