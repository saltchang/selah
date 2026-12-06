import { registerSW } from "virtual:pwa-register";
import { readScore, saveScore, scoreKeys } from "./offline-store";

const COPIES = 20;
const text = (id: string, value: string) => {
  document.getElementById(id)!.textContent = value;
};

registerSW({ immediate: true });
text("network", navigator.onLine ? "online" : "offline: editing is not available");

async function showSaved() {
  const started = performance.now();
  const keys = await scoreKeys();
  const files = await Promise.all(keys.map((k) => readScore(String(k))));
  const bytes = files.reduce((sum, f) => sum + (f?.size ?? 0), 0);
  const types = new Set(files.map((f) => f?.type));
  const ms = (performance.now() - started).toFixed(0);
  text("saved", `${files.length} files, ${bytes} bytes, ${[...types].join(",")}, read in ${ms} ms`);
}

document.getElementById("download")!.addEventListener("click", async () => {
  const started = performance.now();
  const file = await (await fetch("/scores/sample.pdf")).blob();
  await Promise.all(Array.from({ length: COPIES }, (_, i) => saveScore(`score-${i}`, file)));
  console.log(`saved ${COPIES} files in ${(performance.now() - started).toFixed(0)} ms`);
  await showSaved();
});

navigator.storage.persist().then((granted) => text("persisted", `persistent storage: ${granted}`));
showSaved();
