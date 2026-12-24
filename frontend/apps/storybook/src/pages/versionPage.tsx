import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { useState } from "react";
import type { LibraryActions } from "web/ui/MusicWorkList";
import { clientRouter } from "web/ui/routes";
import { noLinks } from "web/ui/testLinks";
import { fakePage } from "./fakeScore";
import {
  fails,
  membership,
  noPeople,
  passkeys,
  reauthentication,
  succeeds,
  totp,
} from "./page";
import { noRecentVersions } from "web/ui/testRecentVersions";

type Read = Awaited<ReturnType<LibraryActions["version"]["get"]>>;
type VersionOfWork = Extract<Read, { ok: true }>["value"];
type AppErrorKind = Extract<Read, { ok: false }>["error"]["kind"];

export const ok = <T,>(value: T) =>
  Promise.resolve({ ok: true as const, value });
export const failsAs = (kind: AppErrorKind) => () =>
  Promise.resolve({ ok: false as const, error: { kind } });

export const work = {
  id: "w1",
  title: "示範詩歌一",
  versionCount: 1,
  revision: 1,
};
export const version: VersionOfWork["version"] = {
  id: "v101",
  catalogNumber: 101,
  kind: "translation",
  language: "zh-Hant",
  key: "Eb",
  timeSignature: "3/4",
  bpm: 72,
  copyright: "示範的詞曲版權聲明。\n教會內部使用。",
  lyrics: [
    {
      kind: "verse",
      label: "V1",
      text: "清晨的光照進小窗\n我把第一句歌輕輕地唱",
    },
    {
      kind: "chorus",
      label: "C",
      text: "示範的歌，一起唱\n示範的歌，一起唱",
    },
    { kind: "bridge", label: "B", text: "安靜一拍\n再唱一次" },
  ],
  revision: 1,
  scoreFiles: [
    { id: "f1", scoreType: "staff", format: "pdf", size: 10 },
    { id: "f2", scoreType: "chord", format: "pdf", size: 10 },
  ],
};

const fakeScore = {
  pages: [1, 2, 3].map(() => ({ width: 595, height: 842 })),
  draw: (index: number, width: number) => ({
    drawn: Promise.resolve(fakePage(width, index + 1)),
    cancel: () => undefined,
  }),
  close: () => undefined,
};

export const library: LibraryActions = {
  list: () => ok({ items: [work], nextCursor: null }),
  get: fails,
  search: fails,
  suggest: fails,
  searchFilters: fails,
  create: fails,
  update: fails,
  remove: fails,
  version: {
    get: () => ok({ work, version }),
    create: fails,
    update: fails,
    remove: fails,
  },
  recentVersions: noRecentVersions,
  links: noLinks,
  people: noPeople,
  role: () => ok("editor" as const),
  scoreFiles: {
    versions: fails,
    upload: fails,
    read: () => ok(fakeScore),
    download: succeeds,
  },
  offline: {
    save: succeeds,
    works: () => ok([]),
    versions: fails,
  },
};

type VersionPageProps = Readonly<{
  /** The use cases that differ from an editor who reads a complete version. */
  actions: Partial<LibraryActions>;
  /** Whether the member opened the version from the side panel. */
  isPanel: boolean;
  /** The screen under the version. */
  screen?: "lyrics" | "score" | "service";
}>;

/** The client at the URL of a version, its lyrics, its score or its service mode, with its own frame and routes. */
export function VersionPage({ actions, isPanel, screen }: VersionPageProps) {
  const [router] = useState(() =>
    clientRouter({
      library: { ...library, ...actions },
      membership,
      totp,
      passkeys,
      reauthentication,
      signOut: succeeds,
      SignInScreen: () => <></>,
      guest: false,
      web: null,
    }),
  );
  const [history] = useState(() => {
    const memory = createMemoryHistory({ initialEntries: ["/"] });
    memory.push(
      ["/versions", version.id, screen].filter(Boolean).join("/"),
      isPanel ? { panel: 1 } : {},
    );
    return memory;
  });
  return <RouterProvider router={router} history={history} />;
}

/** The actions of an editor whose version differs in some fields. */
export const withVersion = (
  change: Partial<VersionOfWork["version"]>,
): Partial<LibraryActions> => ({
  version: {
    get: () => ok({ work, version: { ...version, ...change } }),
    create: fails,
    update: fails,
    remove: fails,
  },
});

export const offlineCopy: Partial<LibraryActions> = {
  version: {
    get: failsAs("unavailable"),
    create: fails,
    update: fails,
    remove: fails,
  },
  offline: {
    ...library.offline,
    works: () => ok([{ work, versions: [version] }]),
  },
};
