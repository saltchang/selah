import type { AppErrorKind } from "@selah/core/application/result";
import type { ScoreDocument } from "@selah/core/application/scoreFile";
import type { MusicWorkSummary } from "@selah/core/domain/library";
import type { Role } from "@selah/core/domain/role";
import { undescribedVersion } from "@selah/core/domain/undescribedVersion";
import type { Version } from "@selah/core/domain/version";
import { activate } from "@selah/i18n";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";
import { webApp } from "./App";
import type { LibraryActions } from "./MusicWorkList";
import { refusedPasskeys } from "./testPasskeys";
import { refusedMembership } from "./testMembership";
import { noLinks } from "./testLinks";
import { noPeople } from "./testPeople";
import { noReauthentication } from "./testReauthentication";
import { refusedTotp } from "./testTotp";

export const ok = <T,>(value: T) =>
  Promise.resolve({ ok: true as const, value });
export const failing = (kind: AppErrorKind) => () =>
  Promise.resolve({ ok: false as const, error: { kind } });

export const work: MusicWorkSummary = {
  id: "w1",
  title: "Work 1",
  versionCount: 1,
  revision: 1,
};
export const version: Version = {
  ...undescribedVersion,
  id: "v1",
  catalogNumber: 101,
  copyright: "© Sample",
  lyrics: [{ kind: "verse", label: "V1", text: "First line" }],
  scoreFiles: [
    { id: "f1", scoreType: "staff", format: "pdf", size: 10 },
    { id: "f2", scoreType: "staff", format: "musicxml", size: 10 },
    { id: "f3", scoreType: "chord", format: "pdf", size: 10 },
    { id: "f4", scoreType: "lead", format: "midi", size: 10 },
  ],
};

export const closed: string[] = [];
export const drawn: (readonly [string, number, number])[] = [];
/** A score file of three pages that fit the reader at 300 pixels wide. */
export const scoreOf = (fileId: string): ScoreDocument<HTMLCanvasElement> => ({
  pages: [1, 2, 3].map(() => ({ width: 300, height: 600 })),
  draw: (index, width) => {
    drawn.push([fileId, index, width]);
    return {
      drawn: Promise.resolve(document.createElement("canvas")),
      cancel: () => undefined,
    };
  },
  close: () => void closed.push(fileId),
});

export type Changes = Readonly<{
  version?: Partial<Version>;
  role?: Role;
  scoreFiles?: Partial<LibraryActions["scoreFiles"]>;
  get?: LibraryActions["version"]["get"];
  works?: LibraryActions["offline"]["works"];
  save?: LibraryActions["offline"]["save"];
}>;

export const libraryOf = (changes: Changes): LibraryActions => ({
  list: () => ok({ items: [work], nextCursor: null }),
  get: failing("unexpected"),
  search: failing("unexpected"),
  suggest: failing("unexpected"),
  searchFilters: failing("unexpected"),
  create: failing("unexpected"),
  update: failing("unexpected"),
  remove: failing("unexpected"),
  version: {
    get:
      changes.get ??
      (() => ok({ work, version: { ...version, ...changes.version } })),
    create: failing("unexpected"),
    update: failing("unexpected"),
    remove: failing("unexpected"),
  },
  links: noLinks,
  people: noPeople,
  role: () => ok<Role>(changes.role ?? "viewer"),
  scoreFiles: {
    versions: failing("unexpected"),
    upload: failing("unexpected"),
    read: (fileId) => ok(scoreOf(fileId)),
    download: failing("unexpected"),
    ...changes.scoreFiles,
  },
  offline: {
    save: changes.save ?? (() => ok(null)),
    works: changes.works ?? (() => ok([])),
    versions: failing("unexpected"),
  },
});

/** Opens the client at the path of a page that shows a score. */
export const showAt = async (path: string, changes: Changes = {}) => {
  window.history.replaceState(null, "", path);
  const done = () => ok(null);
  render(
    await webApp({
      library: libraryOf(changes),
      totp: refusedTotp,
      passkeys: refusedPasskeys,
      membership: refusedMembership,
      reauthentication: noReauthentication,
      identity: {
        setPassword: done,
        signIn: () => ok("signedIn" as const),
        finishSignIn: () => ok(0),
        signOut: done,
        listSignInProviders: () => ok([]),
        signInMethods: () => ok({ signInLink: false, passkey: false }),
        requestSignInLink: done,
        signInWithLink: () => ok({ next: "signedIn" as const, app: null }),
        signInWithPasskey: failing("unexpected"),
      },
      setupToken: null,
      signInLinkToken: null,
      authorizeApp: failing("unexpected"),
      offer: null,
    }),
  );
};

export const button = (name: string) =>
  screen.findByRole<HTMLButtonElement>("button", { name });
export const press = async (name: string) =>
  fireEvent.click(await button(name));
/** The page on view: the reader also draws the pages beside it, which are inert. */
export const page = async () => {
  // On a busy machine the first page takes longer than the 1 second that findBy waits.
  const sheets = await screen.findAllByRole(
    "img",
    { name: /^第 \d 頁$/ },
    { timeout: 4000 },
  );
  const shown = sheets.find(
    (sheet: Readonly<Pick<Element, "closest">>) => !sheet.closest("[inert]"),
  );
  if (!shown) throw new Error("no page on view");
  return shown;
};

// jsdom has no layout: the reader is 400 by 600 pixels.
export class FixedSize {
  static width = 400;
  constructor(private readonly onResize: ResizeObserverCallback) {}
  readonly observe = () =>
    this.onResize(
      [
        {
          contentRect: { width: FixedSize.width, height: 600 },
        } as ResizeObserverEntry,
      ],
      this,
    );
  readonly unobserve = () => undefined;
  readonly disconnect = () => undefined;
}

/** Gives each test a screen and score files, and takes them away after it. */
export const useFakeScores = () => {
  beforeEach(() => {
    vi.stubGlobal("ResizeObserver", FixedSize);
    // jsdom has neither.
    HTMLElement.prototype.scrollTo = () => undefined;
    HTMLElement.prototype.getAnimations = () => [];
    FixedSize.width = 400;
    closed.length = 0;
    drawn.length = 0;
    return activate("zh-Hant-TW");
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });
};
