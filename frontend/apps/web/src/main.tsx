import {
  authorizeApp,
  setPassword,
  signIn,
  signOut,
} from "@selah/core/application/identity";
import { listMusicWorks } from "@selah/core/application/library";
import { activate, pickLocale } from "@selah/i18n";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { appLinkFor, appSignInRequestOf } from "./infrastructure/appSignIn";
import { identityGateway } from "./infrastructure/identity";
import { musicWorkReader } from "./infrastructure/library";
import { setupTokenOf } from "./infrastructure/setupLink";
import { App } from "./ui/App";

await activate(pickLocale(navigator.languages));

const setupToken = setupTokenOf(window.location);
const removeTokenFromAddressBarAndHistory = () => {
  window.history.replaceState(null, "", "/");
};
if (setupToken !== null) removeTokenFromAddressBarAndHistory();

const gateway = identityGateway(window.location.origin);
const appSignInRequest = appSignInRequestOf(window.location);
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
        }}
        setupToken={setupToken}
        authorizeApp={
          appSignInRequest &&
          appLinkFor(authorizeApp(gateway), appSignInRequest)
        }
      />
    </StrictMode>,
  );
}
