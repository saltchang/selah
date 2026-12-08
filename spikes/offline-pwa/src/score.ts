// Renders the JBIG2 and JPEG 2000 test PDF with PDF.js and counts the pixels that each image painted.
import { getDocument, GlobalWorkerOptions } from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

GlobalWorkerOptions.workerSrc = workerUrl;
const result = document.getElementById("result")!;

async function render() {
  const started = performance.now();
  const pdf = await getDocument({ url: "/scores/jbig2-jpx.pdf", wasmUrl: "/pdfjs/" }).promise;
  const page = await pdf.getPage(1);
  const viewport = page.getViewport({ scale: 1 });
  const canvas = document.getElementById("page") as HTMLCanvasElement;
  canvas.width = viewport.width;
  canvas.height = viewport.height;
  await page.render({ canvas, viewport }).promise;
  const ms = (performance.now() - started).toFixed(0);

  const pixels = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
  const count = (x0: number, y0: number, x1: number, y1: number, test: (r: number, g: number, b: number) => boolean) => {
    let n = 0;
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        const i = (y * pixels.width + x) * 4;
        if (test(pixels.data[i]!, pixels.data[i + 1]!, pixels.data[i + 2]!)) n++;
      }
    return n;
  };
  // The JBIG2 image covers x 50 to 550, y 67 to 192; the JPEG 2000 image x 150 to 450, y 292 to 492.
  const black = count(50, 67, 550, 192, (r, g, b) => r < 64 && g < 64 && b < 64);
  const colored = count(150, 292, 450, 492, (r, _g, b) => Math.abs(r - b) > 64);
  result.textContent = `rendered in ${ms} ms; JBIG2 black pixels ${black}; JPEG 2000 colored pixels ${colored}`;
}

render().catch((error) => (result.textContent = `error: ${error}`));
