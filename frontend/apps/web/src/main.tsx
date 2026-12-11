import {
  authorizeApp,
  listSignInProviders,
  requestSignInLink,
  setPassword,
  signIn,
  signInMethods,
  signInWithLink,
  signOut,
} from "@selah/core/application/identity";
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
import { appLinkFor, appSignInRequestOf } from "./infrastructure/appSignIn";
import { identityGateway } from "./infrastructure/identity";
import { musicWorkReader, musicWorkWriter } from "./infrastructure/library";
import {
  scoreFileContent,
  scoreFileReader,
  scoreFileWriter,
} from "./infrastructure/scoreFile";
import { forgettingRevokedSession } from "./infrastructure/problem";
import { pdfScoreReader } from "./infrastructure/scoreReader";
import {
  setupTokenOf,
  signInFailedAt,
  signInLinkTokenOf,
} from "./infrastructure/setupLink";
import { App } from "./ui/App";

await activate(pickLocale(navigator.languages));

const setupToken = setupTokenOf(window.location);
const signInLinkToken = signInLinkTokenOf(window.location);
const signInFailed = signInFailedAt(window.location);
const removeArrivalFromAddressBarAndHistory = () => {
  window.history.replaceState(null, "", "/");
};
if (setupToken !== null || signInLinkToken !== null || signInFailed)
  removeArrivalFromAddressBarAndHistory();

const origin = window.location.origin;
const appSignInRequest = appSignInRequestOf(window.location);
const storage = indexedDbStorage();
const apiFetch = forgettingRevokedSession(fetch, storage.clear);
const gateway = identityGateway(origin, apiFetch);
const reader = musicWorkReader(origin, apiFetch);
const writer = musicWorkWriter(origin, apiFetch);
const versionReader = scoreFileReader(origin, apiFetch);
const content = scoreFileContent(origin, apiFetch);
// The service worker keeps the app shell, so the web client opens without a connection (docs/architecture/architecture.md#離線).
if (import.meta.env.PROD) void navigator.serviceWorker?.register("/sw.js");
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
            upload: uploadScoreFile(scoreFileWriter(origin, apiFetch)),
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
        identity={{
          setPassword: setPassword(gateway),
          signIn: signIn(gateway),
          signOut: signOut(gateway, storage),
          listSignInProviders: listSignInProviders(gateway),
          signInMethods: signInMethods(gateway),
          requestSignInLink: requestSignInLink(gateway),
          signInWithLink: signInWithLink(gateway),
        }}
        setupToken={setupToken}
        authorizeApp={
          appSignInRequest &&
          appLinkFor(authorizeApp(gateway), appSignInRequest)
        }
        signInLinkToken={signInLinkToken}
        signInFailed={signInFailed}
      />
    </StrictMode>,
  );
}
