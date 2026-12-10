import {
  requestSignInLink,
  setPassword,
  signIn,
  signInMethods,
  signInWithLink,
  signOut,
} from "@selah/core/application/identity";
import { listMusicWorks } from "@selah/core/application/library";
import { activate, pickLocale } from "@selah/i18n";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { identityGateway } from "./infrastructure/identity";
import { musicWorkReader } from "./infrastructure/library";
import { setupTokenOf, signInLinkTokenOf } from "./infrastructure/setupLink";
import { App } from "./ui/App";

await activate(pickLocale(navigator.languages));

const setupToken = setupTokenOf(window.location);
const signInLinkToken = signInLinkTokenOf(window.location);
const removeTokenFromAddressBarAndHistory = () => {
  window.history.replaceState(null, "", "/");
};
if (setupToken !== null || signInLinkToken !== null)
  removeTokenFromAddressBarAndHistory();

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
          signInMethods: signInMethods(gateway),
          requestSignInLink: requestSignInLink(gateway),
          signInWithLink: signInWithLink(gateway),
        }}
        setupToken={setupToken}
        signInLinkToken={signInLinkToken}
      />
    </StrictMode>,
  );
}
