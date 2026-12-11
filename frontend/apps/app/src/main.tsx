import {
  createMusicWork,
  getMusicWork,
  listMusicWorks,
  updateMusicWork,
} from "@selah/core/application/library";
import {
  listVersions,
  uploadScoreFile,
} from "@selah/core/application/scoreFile";
import { activate, pickLocale } from "@selah/i18n";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { musicWorkReader, musicWorkWriter } from "web/infrastructure/library";
import { scoreFileReader, scoreFileWriter } from "web/infrastructure/scoreFile";
import { pdfScoreReader } from "web/infrastructure/scoreReader";
import { appConnection, appFetch } from "./infrastructure/tauri";
import { App } from "./ui/App";

await activate(pickLocale(navigator.languages));

// The Rust process sends each request to the server that the member chose; the webview's origin only fills the URL.
const origin = window.location.origin;
const fetch = appFetch();
const reader = musicWorkReader(origin, fetch);
const writer = musicWorkWriter(origin, fetch);
const root = document.getElementById("root");
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App
        library={{
          list: listMusicWorks(reader),
          get: getMusicWork(reader),
          create: createMusicWork(writer),
          update: updateMusicWork(writer),
          scoreFiles: {
            versions: listVersions(scoreFileReader(origin, fetch)),
            upload: uploadScoreFile(scoreFileWriter(origin, fetch)),
            // shortcut: PDF.js fetches the score file itself, without the App's token, so the App cannot open score
            // files yet; read them through appFetch once an issue adds score files to the App.
            read: pdfScoreReader(origin),
          },
        }}
        connection={appConnection()}
      />
    </StrictMode>,
  );
}
