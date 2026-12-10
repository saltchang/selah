import { listMusicWorks } from "@selah/core/application/library";
import { activate, pickLocale } from "@selah/i18n";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { musicWorkReader } from "./infrastructure/library";
import { App } from "./ui/App";

await activate(pickLocale(navigator.languages));

const root = document.getElementById("root");
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App
        listMusicWorks={listMusicWorks(musicWorkReader(window.location.origin))}
      />
    </StrictMode>,
  );
}
