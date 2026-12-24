import {
  authorizeApp,
  finishSignIn,
  currentRole,
  listSignInProviders,
  requestSignInLink,
  setPassword,
  signIn,
  signInMethods,
  signInWithLink,
  signInWithPasskey,
  signOut,
} from "@selah/core/application/identity";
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
import { hydrate } from "./ui/hydrate";
import { appLinkFor } from "./infrastructure/appSignIn";
import { copyText } from "./infrastructure/clipboard";
import { browserDownload } from "./infrastructure/download";
import { identityGateway } from "./infrastructure/identity";
import { musicWorkReader, musicWorkWriter } from "./infrastructure/library";
import { workLinkReader, workLinkWriter } from "./infrastructure/link";
import { memberGateway } from "./infrastructure/member";
import {
  scoreFileContent,
  scoreFileReader,
  scoreFileWriter,
} from "./infrastructure/scoreFile";
import {
  forgettingRevokedSession,
  reauthenticating,
} from "./infrastructure/problem";
import { reauthenticationGateway } from "./infrastructure/reauthentication";
import { passkeyGateway } from "./infrastructure/passkey";
import { personGateway } from "./infrastructure/person";
import { recentVersionGateway } from "./infrastructure/recentVersion";
import { searchReader } from "./infrastructure/search";
import { versionReader, versionWriter } from "./infrastructure/version";
import { pdfScoreReader } from "./infrastructure/scoreReader";
import {
  invitationTokenOf,
  setupTokenOf,
  signInLinkTokenOf,
} from "./infrastructure/setupLink";
import { totpGateway } from "./infrastructure/totp";
import { signInPageOf } from "./ui/signInPage";
import { webApp } from "./ui/App";
import "./styles.css";

// The server picked the prerendered page's locale from Accept-Language, so the client keeps it and takes the page over.
const offer = signInPageOf(document);
await activate(offer?.locale ?? pickLocale(navigator.languages));

const setupToken = setupTokenOf(window.location);
const signInLinkToken = signInLinkTokenOf(window.location);
const invitationToken = invitationTokenOf(window.location);
// The token stays in memory only, so the address bar and the history do not keep it.
if ((setupToken ?? signInLinkToken ?? invitationToken) !== null)
  window.history.replaceState(null, "", window.location.pathname);

const origin = window.location.origin;
const storage = indexedDbStorage();
const prompt = reauthenticationPrompt();
const apiFetch = forgettingRevokedSession(fetch, storage.clear);
const sensitiveFetch = reauthenticating(apiFetch, prompt.ask);
const reauthentication = reauthenticationGateway(origin, sensitiveFetch);
const gateway = identityGateway(origin, apiFetch);
const reader = musicWorkReader(origin, apiFetch);
const writer = musicWorkWriter(origin, apiFetch);
const versions = versionWriter(origin, apiFetch);
const recentVersions = recentVersionGateway(origin, apiFetch);
const search = searchReader(origin, apiFetch);
const versionsReader = scoreFileReader(origin, apiFetch);
const content = scoreFileContent(origin, apiFetch);
// The service worker keeps the app shell, so the web client opens without a connection (docs/architecture/architecture.md#離線).
if (import.meta.env.PROD) void navigator.serviceWorker?.register("/sw.js");
const root = document.getElementById("root");
// Not a top-level `await`: the chunk of the home page, which `webApp` waits for, imports this one and would never run.
const opening = webApp({
  library: {
    list: listMusicWorks(reader),
    search: searchLibrary(search),
    suggest: suggestMatches(search),
    searchFilters: search.filters,
    get: getMusicWork(reader),
    create: createMusicWork(writer),
    update: updateMusicWork(writer),
    remove: deleteMusicWork(writer),
    version: {
      get: getVersion(versionReader(origin, apiFetch)),
      create: createVersion(versions),
      update: updateVersion(versions),
      remove: deleteVersion(versions),
    },
    links: {
      ...workLinkReader(origin, apiFetch),
      ...workLinkWriter(origin, apiFetch),
    },
    people: personGateway(origin, apiFetch),
    role: currentRole(gateway),
    scoreFiles: {
      versions: listVersions(versionsReader),
      upload: uploadScoreFile(scoreFileWriter(origin, apiFetch)),
      read: pdfScoreReader(contentOrSaved(content, storage)),
      download: browserDownload(origin),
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
  },
  totp: {
    ...totpGateway(origin, sensitiveFetch),
    ensureRecent: reauthentication.ensureRecent,
  },
  passkeys: passkeyGateway(origin, sensitiveFetch),
  reauthentication: { prompt, gateway: reauthentication },
  membership: {
    members: memberGateway(
      origin,
      () => Promise.resolve(origin),
      sensitiveFetch,
    ),
    copy: copyText,
    invitationToken,
  },
  identity: {
    setPassword: setPassword(gateway),
    signIn: signIn(gateway),
    finishSignIn: finishSignIn(gateway),
    signOut: signOut(gateway, storage),
    listSignInProviders: listSignInProviders(gateway),
    signInMethods: signInMethods(gateway),
    requestSignInLink: requestSignInLink(gateway),
    signInWithLink: signInWithLink(gateway),
    signInWithPasskey: signInWithPasskey(gateway),
  },
  setupToken,
  authorizeApp: appLinkFor(
    authorizeApp(gateway),
    reauthentication.ensureRecent,
  ),
  signInLinkToken,
  offer,
});
const show = async () => {
  const app = <StrictMode>{await opening}</StrictMode>;
  if (offer !== null) hydrate(app);
  else if (root !== null) createRoot(root).render(app);
};
void show();
