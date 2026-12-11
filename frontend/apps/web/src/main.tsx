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
import {
  listVersions,
  uploadScoreFile,
} from "@selah/core/application/scoreFile";
import { activate, pickLocale } from "@selah/i18n";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { appLinkFor, appSignInRequestOf } from "./infrastructure/appSignIn";
import { identityGateway } from "./infrastructure/identity";
import { musicWorkReader, musicWorkWriter } from "./infrastructure/library";
import { scoreFileReader, scoreFileWriter } from "./infrastructure/scoreFile";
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

const gateway = identityGateway(window.location.origin);
const appSignInRequest = appSignInRequestOf(window.location);
const reader = musicWorkReader(window.location.origin);
const writer = musicWorkWriter(window.location.origin);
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
            versions: listVersions(scoreFileReader(window.location.origin)),
            upload: uploadScoreFile(scoreFileWriter(window.location.origin)),
            read: pdfScoreReader(window.location.origin),
          },
        }}
        identity={{
          setPassword: setPassword(gateway),
          signIn: signIn(gateway),
          signOut: signOut(gateway),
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
