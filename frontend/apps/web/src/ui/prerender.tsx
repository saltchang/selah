import { reauthenticationPrompt } from "@selah/core/application/reauthentication";
import { activate } from "@selah/i18n";
import { StrictMode } from "react";
import { prerender } from "react-dom/static";
import type { SignInPage } from "./signInPage";
import { webApp } from "./App";
import type { LibraryActions } from "./MusicWorkList";

// The sign-in page calls no action before the client takes it over.
const unused = () => new Promise<never>(() => {});

const library: LibraryActions = {
  list: unused,
  get: unused,
  search: unused,
  suggest: unused,
  searchFilters: unused,
  create: unused,
  update: unused,
  remove: unused,
  version: { get: unused, create: unused, update: unused, remove: unused },
  links: {
    themes: unused,
    themesOf: unused,
    referencesOf: unused,
    relatedTo: unused,
    addTheme: unused,
    removeTheme: unused,
    addReference: unused,
    removeReference: unused,
    relate: unused,
    unrelate: unused,
  },
  people: {
    find: unused,
    get: unused,
    create: unused,
    update: unused,
    creditsOf: unused,
    credits: unused,
    addCredit: unused,
    removeCredit: unused,
  },
  role: unused,
  scoreFiles: {
    versions: unused,
    upload: unused,
    read: unused,
    download: unused,
  },
  recentVersions: { list: unused, record: unused, forget: unused },
  offline: {
    save: unused,
    works: unused,
    versions: unused,
  },
};

/** The HTML of `#root` that the web client renders for a visitor at the path, before any request to the API. */
export const renderSignInPage = async (
  page: SignInPage,
  path = "/",
): Promise<string> => {
  window.history.replaceState(null, "", path);
  await activate(page.locale);
  const app = await webApp({
    library,
    totp: {
      status: unused,
      ensureRecent: unused,
      enrol: unused,
      activate: unused,
      deactivate: unused,
      regenerateRecoveryCodes: unused,
    },
    passkeys: { list: unused, register: unused, remove: unused },
    reauthentication: {
      prompt: reauthenticationPrompt(),
      gateway: {
        methods: unused,
        withPassword: unused,
        withPasskey: unused,
        ensureRecent: unused,
      },
    },
    membership: {
      members: {
        currentMember: unused,
        members: unused,
        resetMfa: unused,
        invitations: unused,
        invite: unused,
        revoke: unused,
        resend: unused,
        createLink: unused,
        heldInvitation: unused,
        accept: unused,
      },
      copy: unused,
      invitationToken: null,
    },
    identity: {
      setPassword: unused,
      signIn: unused,
      finishSignIn: unused,
      signOut: unused,
      listSignInProviders: unused,
      signInMethods: unused,
      requestSignInLink: unused,
      signInWithLink: unused,
      signInWithPasskey: unused,
    },
    setupToken: null,
    signInLinkToken: null,
    authorizeApp: unused,
    offer: page,
  });
  const { prelude } = await prerender(<StrictMode>{app}</StrictMode>);
  return new Response(prelude).text();
};
