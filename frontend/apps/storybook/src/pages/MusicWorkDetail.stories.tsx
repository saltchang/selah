import type { Meta, StoryObj } from "@storybook/react-vite";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { useState } from "react";
import { expect, screen, spyOn, userEvent, within } from "storybook/test";
import type { LibraryActions } from "web/ui/MusicWorkList";
import { clientRouter } from "web/ui/routes";
import { noLinks } from "web/ui/testLinks";
import {
  fails,
  membership,
  noPeople,
  peopleFailing,
  peopleLoading,
  peopleWith,
  page,
  succeeds,
  passkeys,
  reauthentication,
  totp,
} from "./page";
import { noRecentVersions } from "web/ui/testRecentVersions";

type Read = Awaited<ReturnType<LibraryActions["get"]>>;
type MusicWork = Extract<Read, { ok: true }>["value"];
type AppErrorKind = Extract<Read, { ok: false }>["error"]["kind"];

const ok = <T,>(value: T) => Promise.resolve({ ok: true as const, value });
const failsAs = (kind: AppErrorKind) => () =>
  Promise.resolve({ ok: false as const, error: { kind } });

const summary = { id: "w1", title: "示範詩歌一", versionCount: 4, revision: 1 };
const work: MusicWork = {
  ...summary,
  subtitle: "A Sample Hymn",
  year: 1779,
  background:
    "這是示範的背景說明，第一段寫作品的由來。\n\n第二段寫作者的生平。<b>標籤</b>顯示為文字。",
  interpretation: "這是示範的詮釋說明，寫這件作品要表達的內容。",
};
const versions = (
  [
    [101, "translation", "zh-Hant", "Eb"],
    [102, "translation", "nan", "D"],
    [215, "arrangement", "en", "F#m"],
    [216, "recording", null, null],
  ] as const
).map(([catalogNumber, kind, language, key]) => ({
  id: `v${catalogNumber}`,
  catalogNumber,
  kind,
  language,
  key,
  timeSignature: null,
  bpm: null,
  copyright: null,
  lyrics: [],
  revision: 1,
  scoreFiles: [],
}));

const library: LibraryActions = {
  list: () => ok({ items: [summary], nextCursor: null }),
  get: () => ok(work),
  search: fails,
  suggest: fails,
  searchFilters: fails,
  create: fails,
  update: fails,
  remove: fails,
  version: { get: fails, create: fails, update: fails, remove: fails },
  recentVersions: noRecentVersions,
  links: {
    ...noLinks,
    themesOf: () =>
      ok([
        { id: "t1", name: "恩典" },
        { id: "t2", name: "救恩" },
      ]),
    referencesOf: () =>
      ok([
        {
          id: "r1",
          book: "EPH",
          startChapter: 2,
          startVerse: 8,
          endChapter: 2,
          endVerse: 9,
        },
      ]),
    relatedTo: () =>
      ok([{ id: "w2", title: "示範詩歌二", subtitle: "Another Sample Hymn" }]),
  },
  people: noPeople,
  role: () => ok("editor" as const),
  scoreFiles: {
    versions: () => ok(versions),
    upload: fails,
    read: fails,
    download: fails,
  },
  offline: {
    save: succeeds,
    works: () => ok([]),
    versions: fails,
  },
};

type WorkPageProps = Readonly<{
  /** The use cases that differ from an editor who reads a complete work. */
  actions: Partial<LibraryActions>;
  /** Whether the member opened the work from the list. */
  isPanel: boolean;
}>;

/** The client at the URL of a work, with its own frame and routes. */
function WorkPage({ actions, isPanel }: WorkPageProps) {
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
    memory.push(`/works/${work.id}`, isPanel ? { panel: 1 } : {});
    return memory;
  });
  return <RouterProvider router={router} history={history} />;
}

const edit = async () =>
  userEvent.click(
    await screen.findByRole("button", { name: /^(編輯|Edit)$/u }),
  );
const save = async () =>
  userEvent.click(
    await screen.findByRole("button", { name: /^(儲存|Save)$/u }),
  );
const year = () => screen.findByRole("textbox", { name: /^(年份|Year)/u });

const meta = {
  title: "Pages/MusicWorkDetail",
  component: WorkPage,
  parameters: page.parameters,
  loaders: page.loaders,
  args: { actions: {}, isPanel: false },
  play: async () => {
    await screen.findByRole("heading", { level: 1, name: work.title });
    await screen.findByText(/215/u);
  },
} satisfies Meta<typeof WorkPage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Panel: Story = { args: { isPanel: true } };

const credited = peopleWith([
  { role: "lyricist", person: { id: "p1", name: "示範作者一" } },
  { role: "composer", person: { id: "p2", name: "示範作者二" } },
  { role: "composer", person: { id: "p3", name: "Sample Author" } },
]);
const editCredits = async () =>
  userEvent.click(
    await screen.findByRole("button", { name: /^(編輯署名|Edit credits)$/u }),
  );

export const Credits: Story = { args: { actions: { people: credited } } };
export const CreditsViewer: Story = {
  args: {
    actions: { people: credited, role: () => ok("viewer" as const) },
  },
};
export const CreditsEditing: Story = {
  args: { actions: { people: credited } },
  play: editCredits,
};
export const CreditsOptions: Story = {
  args: { actions: { people: peopleWith([]) } },
  parameters: {
    // React Aria hides the page from screen readers while the list is open. Tab closes the list before it leaves the
    // field, so the focus never reaches a hidden element.
    a11y: { options: { rules: { "aria-hidden-focus": { enabled: false } } } },
  },
  play: async () => {
    await editCredits();
    await userEvent.type(
      await screen.findByRole("combobox", { name: /^(人物|Person)/u }),
      "示範",
    );
    await screen.findByRole("option", { name: "示範作者二" });
  },
};
export const CreditsNone: Story = {
  args: { actions: { people: peopleWith([]) } },
};
export const CreditsLoading: Story = {
  args: { actions: { people: peopleLoading } },
};
export const CreditsError: Story = {
  args: { actions: { people: peopleFailing } },
};
/** The longest title, without a place to break the line, over a record that is higher than the panel. */
export const PanelLongTitle: Story = {
  args: {
    isPanel: true,
    actions: {
      get: () =>
        ok({
          ...work,
          title: "🎵".repeat(200),
          background: "這是示範的背景說明。".repeat(180),
        }),
    },
  },
  play: async () => {
    const heading = await screen.findByRole("heading", {
      level: 1,
      name: /^🎵+$/u,
    });
    const library = screen.getByRole("link", { name: /^(曲庫|Library)$/u });
    const current = screen.getAllByText(/^🎵+$/u, { selector: ":not(h1)" });
    await expect(library.getBoundingClientRect().top).toBeGreaterThanOrEqual(0);
    for (const element of current)
      await expect(element.getBoundingClientRect().bottom).toBeLessThanOrEqual(
        heading.getBoundingClientRect().top,
      );
  },
};
export const Viewer: Story = {
  args: { actions: { role: () => ok("viewer" as const) } },
};
export const WithoutDetails: Story = {
  args: {
    actions: {
      get: () =>
        ok({
          ...work,
          subtitle: null,
          year: null,
          background: null,
          interpretation: null,
        }),
    },
  },
};
/** The copy on the device, which has no background or interpretation. */
export const Offline: Story = {
  args: {
    actions: {
      get: failsAs("unavailable"),
      offline: {
        ...library.offline,
        works: () => ok([{ work: summary, versions }]),
      },
    },
  },
  beforeEach: () => {
    spyOn(navigator, "onLine", "get").mockReturnValue(false);
  },
};
export const NotFound: Story = {
  args: { actions: { get: failsAs("notFound") } },
  play: async () => {
    await screen.findByText(/找不到|cannot find/u);
  },
};
export const Editing: Story = {
  play: async () => {
    await edit();
    await year();
  },
};
export const PanelEditing: Story = {
  ...Editing,
  args: { isPanel: true },
};
export const Invalid: Story = {
  play: async () => {
    await edit();
    await userEvent.clear(
      await screen.findByRole("textbox", { name: /^(標題|Title)/u }),
    );
    await userEvent.clear(await year());
    await userEvent.type(await year(), "17 世紀");
    await save();
    await screen.findByText(/9999/u);
  },
};
export const Stale: Story = {
  args: { actions: { update: failsAs("conflict") } },
  play: async () => {
    await edit();
    await userEvent.clear(await year());
    await userEvent.type(await year(), "1780");
    await save();
    await screen.findByRole("button", { name: /^(重新載入|Reload)$/u });
  },
};

const administrator = { role: () => ok("administrator" as const) };
const pressDelete = async () =>
  userEvent.click(
    await screen.findByRole("button", { name: /^(刪除|Delete)$/u }),
  );
export const Administrator: Story = { args: { actions: administrator } };
export const DeleteQuestion: Story = {
  args: { actions: administrator },
  play: async () => {
    await pressDelete();
    await screen.findByRole("alertdialog");
  },
};
export const DeleteFailed: Story = {
  args: { actions: administrator },
  play: async () => {
    await pressDelete();
    const question = within(await screen.findByRole("alertdialog"));
    await userEvent.click(
      question.getByRole("button", { name: /^(刪除|Delete)$/u }),
    );
    await screen.findByRole("alert");
  },
};
export const AddingVersion: Story = {
  play: async () => {
    await userEvent.click(
      await screen.findByRole("button", { name: /^(新增版本|New version)$/u }),
    );
    await screen.findByRole("textbox", { name: /^(編號|Catalog number)/u });
  },
};
export const PanelAddingVersion: Story = {
  ...AddingVersion,
  args: { isPanel: true },
};
