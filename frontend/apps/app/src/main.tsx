import { signOut } from "@selah/core/application/identity";
import {
  createMusicWork,
  getMusicWork,
  listMusicWorks,
  updateMusicWork,
} from "@selah/core/application/library";
import { saveMusicWork, savedVersions } from "@selah/core/application/offline";
import {
  listVersions,
  uploadScoreFile,
} from "@selah/core/application/scoreFile";
import { indexedDbStorage } from "@selah/offline";
import { activate, pickLocale } from "@selah/i18n";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { musicWorkReader, musicWorkWriter } from "web/infrastructure/library";
import {
  scoreFileContent,
  scoreFileReader,
  scoreFileWriter,
} from "web/infrastructure/scoreFile";
import { identityGateway } from "web/infrastructure/identity";
import { forgettingRevokedSession } from "web/infrastructure/problem";
import { totpGateway } from "web/infrastructure/totp";
import { pdfScoreReader } from "web/infrastructure/scoreReader";
import { appConnection, appFetch, appSignOut } from "./infrastructure/tauri";
import { App } from "./ui/App";
import "./styles.css";

await activate(pickLocale(navigator.languages));

// The Rust process sends each request to the server that the member chose; the webview's origin only fills the URL.
const origin = window.location.origin;
const storage = indexedDbStorage();
const fetch = forgettingRevokedSession(appFetch(), storage.clear);
const reader = musicWorkReader(origin, fetch);
const writer = musicWorkWriter(origin, fetch);
const versionReader = scoreFileReader(origin, fetch);
const content = scoreFileContent(origin, fetch);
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
            versions: listVersions(versionReader),
            upload: uploadScoreFile(scoreFileWriter(origin, fetch)),
            read: pdfScoreReader(content),
          },
          offline: {
            save: saveMusicWork(versionReader, content, storage),
            works: storage.works,
            scoreFiles: {
              versions: savedVersions(storage),
              upload: null,
              read: pdfScoreReader(storage.scoreFile),
            },
          },
        }}
        totp={totpGateway(origin, fetch)}
        connection={appConnection()}
        signOut={signOut(appSignOut(identityGateway(origin, fetch)), storage)}
      />
    </StrictMode>,
  );
}
