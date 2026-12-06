// Writes a 3 MB PDF, the size of a typical scanned score page set, so the spike needs no real score.
import { mkdirSync, writeFileSync } from "node:fs";

const padding = "0".repeat(3 * 1024 * 1024);
const objects = [
  "<< /Type /Catalog /Pages 2 0 R >>",
  "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
  "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R >>",
  `<< /Length ${padding.length} >>\nstream\n${padding}\nendstream`,
];
let body = "%PDF-1.7\n";
const offsets = objects.map((object, index) => {
  const offset = body.length;
  body += `${index + 1} 0 obj\n${object}\nendobj\n`;
  return offset;
});
const xref = body.length;
body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
body += offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("");
body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
mkdirSync("public/scores", { recursive: true });
writeFileSync("public/scores/sample.pdf", body);
