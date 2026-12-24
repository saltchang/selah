import { currentRole, signOut } from "@selah/core/application/identity";
import {
  createMusicWork,
  deleteMusicWork,
  getMusicWork,
  listMusicWorks,
  updateMusicWork,
} from "@selah/core/application/library";
import {
  contentOrSaved,
  saveMusicWork,
  savedVersions,
} from "@selah/core/application/offline";
import { listRecentVersions } from "@selah/core/application/recentVersion";
import { reauthenticationPrompt } from "@selah/core/application/reauthentication";
import {
  listVersions,
  uploadScoreFile,
} from "@selah/core/application/scoreFile";
import { searchLibrary, suggestMatches } from "@selah/core/application/search";
import {
  createVersion,
  deleteVersion,
  getVersion,
  updateVersion,
} from "@selah/core/application/version";
import { indexedDbStorage } from "@selah/offline";
import { activate, pickLocale } from "@selah/i18n";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { copyText } from "web/infrastructure/clipboard";
import { musicWorkReader, musicWorkWriter } from "web/infrastructure/library";
import {
  scoreFileContent,
  scoreFileReader,
  scoreFileWriter,
} from "web/infrastructure/scoreFile";
import { identityGateway } from "web/infrastructure/identity";
import { workLinkReader, workLinkWriter } from "web/infrastructure/link";
import { memberGateway } from "web/infrastructure/member";
import {
  forgettingRevokedSession,
  reauthenticating,
} from "web/infrastructure/problem";
import { reauthenticationGateway } from "web/infrastructure/reauthentication";
import { passkeyGateway } from "web/infrastructure/passkey";
import { personGateway } from "web/infrastructure/person";
import { recentVersionGateway } from "web/infrastructure/recentVersion";
import { searchReader } from "web/infrastructure/search";
import { totpGateway } from "web/infrastructure/totp";
import { versionReader, versionWriter } from "web/infrastructure/version";
import { pdfScoreReader } from "web/infrastructure/scoreReader";
import { invitationTokenOf } from "web/infrastructure/setupLink";
import {
  appConnection,
  appDownload,
  appFetch,
  appSignOut,
} from "./infrastructure/tauri";
import { App } from "./ui/App";
import "./styles.css";

await activate(pickLocale(navigator.languages));

// The Rust process sends each request to the server that the member chose; the webview's origin only fills the URL.
const origin = window.location.origin;
const storage = indexedDbStorage();
const prompt = reauthenticationPrompt();
const fetch = forgettingRevokedSession(appFetch(), storage.clear);
const sensitiveFetch = reauthenticating(fetch, prompt.ask);
const { ensureRecent } = reauthenticationGateway(origin, sensitiveFetch);
const gateway = identityGateway(origin, fetch);
const reader = musicWorkReader(origin, fetch);
const writer = musicWorkWriter(origin, fetch);
const versions = versionWriter(origin, fetch);
const recentVersions = recentVersionGateway(origin, fetch);
const search = searchReader(origin, fetch);
const versionsReader = scoreFileReader(origin, fetch);
const content = scoreFileContent(origin, fetch);
const connection = appConnection();
const serverUrl = async () => (await connection.server()) ?? origin;
const invitationToken = invitationTokenOf(window.location);
if (invitationToken !== null)
  window.history.replaceState(null, "", window.location.pathname);
const root = document.getElementById("root");
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App
        library={{
          list: listMusicWorks(reader),
          search: searchLibrary(search),
          suggest: suggestMatches(search),
          searchFilters: search.filters,
          get: getMusicWork(reader),
          create: createMusicWork(writer),
          update: updateMusicWork(writer),
          remove: deleteMusicWork(writer),
          version: {
            get: getVersion(versionReader(origin, fetch)),
            create: createVersion(versions),
            update: updateVersion(versions),
            remove: deleteVersion(versions),
          },
          links: {
            ...workLinkReader(origin, fetch),
            ...workLinkWriter(origin, fetch),
          },
          people: personGateway(origin, fetch),
          role: currentRole(gateway),
          scoreFiles: {
            versions: listVersions(versionsReader),
            upload: uploadScoreFile(scoreFileWriter(origin, fetch)),
            read: pdfScoreReader(contentOrSaved(content, storage)),
            download: appDownload(),
          },
          recentVersions: {
            list: listRecentVersions(recentVersions, storage),
            record: recentVersions.record,
            forget: storage.forgetRecentVersions,
          },
          offline: {
            save: saveMusicWork(versionsReader, content, storage),
            works: storage.works,
            versions: savedVersions(storage),
          },
        }}
        totp={{ ...totpGateway(origin, sensitiveFetch), ensureRecent }}
        // The webview cannot create a passkey for the domain of the server.
        passkeys={{ ...passkeyGateway(origin, sensitiveFetch), register: null }}
        membership={{
          members: memberGateway(origin, serverUrl, sensitiveFetch),
          copy: copyText,
          invitationToken,
        }}
        connection={connection}
        prompt={prompt}
        signOut={signOut(appSignOut(gateway), storage)}
      />
    </StrictMode>,
  );
}
