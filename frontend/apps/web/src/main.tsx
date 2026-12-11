import { setPassword, signIn, signOut } from "@selah/core/application/identity";
import {
  createMusicWork,
  getMusicWork,
  listMusicWorks,
  updateMusicWork,
} from "@selah/core/application/library";
import { activate, pickLocale } from "@selah/i18n";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { identityGateway } from "./infrastructure/identity";
import { musicWorkReader, musicWorkWriter } from "./infrastructure/library";
import { setupTokenOf } from "./infrastructure/setupLink";
import { App } from "./ui/App";

await activate(pickLocale(navigator.languages));

const setupToken = setupTokenOf(window.location);
const removeTokenFromAddressBarAndHistory = () => {
  window.history.replaceState(null, "", "/");
};
if (setupToken !== null) removeTokenFromAddressBarAndHistory();

const gateway = identityGateway(window.location.origin);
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
        }}
        identity={{
          setPassword: setPassword(gateway),
          signIn: signIn(gateway),
          signOut: signOut(gateway),
        }}
        setupToken={setupToken}
      />
    </StrictMode>,
  );
}
