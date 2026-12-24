import type { Meta, StoryObj } from "@storybook/react-vite";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { useState } from "react";
import { screen, spyOn, userEvent } from "storybook/test";
import type { LibraryActions } from "web/ui/MusicWorkList";
import { clientRouter } from "web/ui/routes";
import { noLinks } from "web/ui/testLinks";
import {
  fails,
  membership,
  noPeople,
  page,
  succeeds,
  passkeys,
  reauthentication,
  totp,
} from "./page";
import { noRecentVersions } from "web/ui/testRecentVersions";

type People = LibraryActions["people"];
type Credit = Extract<
  Awaited<ReturnType<People["creditsOf"]>>,
  { ok: true }
>["value"]["items"][number];

const ok = <T,>(value: T) => Promise.resolve({ ok: true as const, value });
const never = () => new Promise<never>(() => {});

const person = { id: "p1", name: "示範作者一", revision: 1 };
const works: readonly Credit["work"][] = [
  { id: "w1", title: "示範詩歌一" },
  {
    id: "w2",
    title: "標題很長的示範詩歌，用來確認窄的畫面會換行而不會超出畫面的寬度",
  },
];
const version = {
  catalogNumber: 101,
  kind: "translation",
  language: "zh-Hant",
} as const;
const credits: readonly Credit[] = [
  ...works.map((work: Credit["work"]) => ({
    role: "lyricist" as const,
    work,
    version: null,
  })),
  ...works.map((work: Credit["work"]) => ({
    role: "translator" as const,
    work,
    version: { ...version, id: `v-${work.id}` },
  })),
];
const people: People = {
  ...noPeople,
  get: () => ok(person),
  creditsOf: () => ok({ items: credits, nextCursor: null }),
};

const library: Omit<LibraryActions, "people" | "role"> = {
  list: () => ok({ items: [], nextCursor: null }),
  get: fails,
  search: fails,
  suggest: fails,
  searchFilters: fails,
  create: fails,
  update: fails,
  remove: fails,
  version: { get: fails, create: fails, update: fails, remove: fails },
  scoreFiles: { versions: fails, upload: fails, read: fails, download: fails },
  recentVersions: noRecentVersions,
  links: noLinks,
  offline: {
    save: succeeds,
    works: () => ok([]),
    versions: fails,
  },
};

type PersonPageProps = Readonly<{
  /** The reads and writes that differ from a person with credits. */
  actions: Partial<People>;
  role: "editor" | "viewer";
  /** Whether the member opened the person from a record or a search. */
  isPanel: boolean;
}>;

/** The client at the URL of a person, with its own frame and routes. */
function PersonPage({ actions, role, isPanel }: PersonPageProps) {
  const [router] = useState(() =>
    clientRouter({
      library: {
        ...library,
        people: { ...people, ...actions },
        role: () => ok(role),
      },
      totp,
      passkeys,
      reauthentication,
      membership,
      signOut: succeeds,
      SignInScreen: () => <></>,
      guest: false,
      web: null,
    }),
  );
  const [history] = useState(() => {
    const memory = createMemoryHistory({ initialEntries: ["/"] });
    memory.push(`/people/${person.id}`, isPanel ? { panel: 1 } : {});
    return memory;
  });
  return <RouterProvider router={router} history={history} />;
}

const rename = async (name: string) => {
  await userEvent.click(
    await screen.findByRole("button", { name: /^(編輯|Edit)$/u }),
  );
  const field = await screen.findByRole("textbox", { name: /^(名稱|Name)/u });
  await userEvent.clear(field);
  if (name !== "") await userEvent.type(field, name);
};
const save = async () =>
  userEvent.click(
    await screen.findByRole("button", { name: /^(儲存|Save)$/u }),
  );

const meta = {
  title: "Pages/PersonDetail",
  component: PersonPage,
  parameters: page.parameters,
  loaders: page.loaders,
  args: { actions: {}, role: "editor", isPanel: false },
  play: async () => {
    await screen.findByRole("heading", { level: 1, name: person.name });
    await screen.findAllByRole("link", { name: "示範詩歌一" });
  },
} satisfies Meta<typeof PersonPage>;

export default meta;
type Story = StoryObj<typeof meta>;

const showsRetry: Story["play"] = async () => {
  await screen.findByRole("button", { name: /^(再試一次|Try again)$/u });
};

export const Default: Story = {};
export const Panel: Story = { args: { isPanel: true } };
export const Viewer: Story = { args: { role: "viewer" } };
export const Loading: Story = {
  args: { actions: { get: never } },
  play: async () => {
    await screen.findByText(/^(載入人物…|Loading the person…)$/u);
  },
};
export const LoadError: Story = {
  args: { actions: { get: fails } },
  play: showsRetry,
};
export const Offline: Story = {
  args: {
    actions: {
      get: () => Promise.resolve({ ok: false, error: { kind: "unavailable" } }),
    },
  },
  beforeEach: () => {
    spyOn(navigator, "onLine", "get").mockReturnValue(false);
  },
  play: showsRetry,
};
export const NotFound: Story = {
  args: { actions: { get: noPeople.get } },
  play: async () => {
    await screen.findByText(/找不到|cannot find/u);
  },
};
export const CreditsNone: Story = {
  args: {
    actions: { creditsOf: () => ok({ items: [], nextCursor: null }) },
  },
  play: async () => {
    await screen.findByText(/^(還沒有署名的作品。|No credited works yet\.)$/u);
  },
};
export const CreditsLoading: Story = {
  args: { actions: { creditsOf: never } },
  play: async () => {
    await screen.findByText(/^(載入署名的作品…|Loading the credited works…)$/u);
  },
};
export const CreditsError: Story = {
  args: { actions: { creditsOf: fails } },
  play: showsRetry,
};
export const Editing: Story = { play: () => rename("示範作者") };
export const Invalid: Story = {
  play: async () => {
    await rename("");
    await save();
    await screen.findByText(/200/u);
  },
};
export const Stale: Story = {
  args: {
    actions: {
      update: () => Promise.resolve({ ok: false, error: { kind: "conflict" } }),
    },
  },
  play: async () => {
    await rename("示範作者");
    await save();
    await screen.findByRole("button", { name: /^(重新載入|Reload)$/u });
  },
};
