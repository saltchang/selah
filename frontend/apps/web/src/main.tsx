import { setPassword, signIn, signOut } from "@selah/core/application/identity";
import { listMusicWorks } from "@selah/core/application/library";
import { activate, pickLocale } from "@selah/i18n";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { identityGateway } from "./infrastructure/identity";
import { musicWorkReader } from "./infrastructure/library";
import { setupTokenOf } from "./infrastructure/setupLink";
import { App } from "./ui/App";

await activate(pickLocale(navigator.languages));

const setupToken = setupTokenOf(window.location);
// The token leaves the address bar and the history entry, so a later visitor of this browser cannot copy it.
if (setupToken !== null) window.history.replaceState(null, "", "/");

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
        }}
        setupToken={setupToken}
      />
    </StrictMode>,
  );
}
