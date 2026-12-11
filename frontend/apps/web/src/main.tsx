import {
  listSignInProviders,
  setPassword,
  signIn,
  signOut,
} from "@selah/core/application/identity";
import { listMusicWorks } from "@selah/core/application/library";
import { activate, pickLocale } from "@selah/i18n";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { identityGateway } from "./infrastructure/identity";
import { musicWorkReader } from "./infrastructure/library";
import { setupTokenOf, signInFailedAt } from "./infrastructure/setupLink";
import { App } from "./ui/App";

await activate(pickLocale(navigator.languages));

const setupToken = setupTokenOf(window.location);
const signInFailed = signInFailedAt(window.location);
const removeArrivalFromAddressBarAndHistory = () => {
  window.history.replaceState(null, "", "/");
};
if (setupToken !== null || signInFailed)
  removeArrivalFromAddressBarAndHistory();

const gateway = identityGateway(window.location.origin);
const root = document.getElementById("root");
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App
        listMusicWorks={listMusicWorks(musicWorkReader(window.location.origin))}
        identity={{
          setPassword: setPassword(gateway),
          signIn: signIn(gateway),
          signOut: signOut(gateway),
          listSignInProviders: listSignInProviders(gateway),
        }}
        setupToken={setupToken}
        signInFailed={signInFailed}
      />
    </StrictMode>,
  );
}
