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
  peopleWith,
  page,
  succeeds,
  passkeys,
  totp,
} from "./page";

type Read = Awaited<ReturnType<LibraryActions["version"]["get"]>>;
type VersionOfWork = Extract<Read, { ok: true }>["value"];
type AppErrorKind = Extract<Read, { ok: false }>["error"]["kind"];

const ok = <T,>(value: T) => Promise.resolve({ ok: true as const, value });
const failsAs = (kind: AppErrorKind) => () =>
  Promise.resolve({ ok: false as const, error: { kind } });

const work = { id: "w1", title: "示範詩歌一", versionCount: 1, revision: 1 };
const version: VersionOfWork["version"] = {
  id: "v101",
  catalogNumber: 101,
  kind: "translation",
  language: "zh-Hant",
  key: "Eb",
  timeSignature: "3/4",
  bpm: 72,
  copyright: "示範的詞曲版權聲明。\n教會內部使用。",
  revision: 1,
  scoreFiles: [
    { id: "f1", scoreType: "staff", format: "pdf", size: 10 },
    { id: "f2", scoreType: "chord", format: "pdf", size: 10 },
  ],
};

const library: LibraryActions = {
  list: () => ok({ items: [work], nextCursor: null }),
  get: fails,
  search: fails,
  create: fails,
  update: fails,
  version: { get: () => ok({ work, version }), update: fails },
  links: noLinks,
  people: noPeople,
  role: () => ok("editor" as const),
  scoreFiles: { versions: fails, upload: null, read: fails },
  offline: {
    save: succeeds,
    works: () => ok([]),
    scoreFiles: { versions: fails, upload: null, read: fails },
  },
};

type VersionPageProps = Readonly<{
  /** The use cases that differ from an editor who reads a complete version. */
  actions: Partial<LibraryActions>;
  /** Whether the member opened the version from the side panel. */
  isPanel: boolean;
}>;

/** The client at the URL of a version, with its own frame and routes. */
function VersionPage({ actions, isPanel }: VersionPageProps) {
  const [router] = useState(() =>
    clientRouter({
      library: { ...library, ...actions },
      membership,
      totp,
      passkeys,
      signOut: succeeds,
      SignInScreen: () => <></>,
      guest: false,
      web: null,
    }),
  );
  const [history] = useState(() => {
    const memory = createMemoryHistory({ initialEntries: ["/"] });
    memory.push(`/versions/${version.id}`, isPanel ? { panel: 1 } : {});
    return memory;
  });
  return <RouterProvider router={router} history={history} />;
}

const press = async (name: Readonly<RegExp>) =>
  userEvent.click(await screen.findByRole("button", { name }));
const edit = () => press(/^(編輯|Edit)$/u);
const save = () => press(/^(儲存|Save)$/u);
const retype = async (name: Readonly<RegExp>, text: string) => {
  const field = await screen.findByRole("textbox", { name });
  await userEvent.clear(field);
  await userEvent.type(field, text);
};
const number = /^(編號|Catalog number)/u;

const meta = {
  title: "Pages/VersionDetail",
  component: VersionPage,
  parameters: page.parameters,
  loaders: page.loaders,
  args: { actions: {}, isPanel: false },
  play: async () => {
    await screen.findByRole("heading", { level: 1, name: work.title });
  },
} satisfies Meta<typeof VersionPage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Panel: Story = { args: { isPanel: true } };

const credited = peopleWith([
  { role: "translator", person: { id: "p1", name: "示範作者一" } },
  { role: "translator", person: { id: "p2", name: "示範作者二" } },
  { role: "arranger", person: { id: "p3", name: "Sample Author" } },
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
export const Viewer: Story = {
  args: { actions: { role: () => ok("viewer" as const) } },
};
export const WithoutDetails: Story = {
  args: {
    actions: {
      version: {
        get: () =>
          ok({
            work,
            version: {
              ...version,
              language: null,
              key: null,
              timeSignature: null,
              bpm: null,
              copyright: null,
              scoreFiles: [],
            },
          }),
        update: fails,
      },
    },
  },
};
/** The copy on the device, which has every field of the version. */
export const Offline: Story = {
  args: {
    actions: {
      version: { get: failsAs("unavailable"), update: fails },
      offline: {
        ...library.offline,
        works: () => ok([{ work, versions: [version] }]),
      },
    },
  },
  beforeEach: () => {
    spyOn(navigator, "onLine", "get").mockReturnValue(false);
  },
};
export const Loading: Story = {
  args: {
    actions: {
      version: { get: () => new Promise(() => undefined), update: fails },
    },
  },
  play: async () => {
    await screen.findByText(/正在載入版本|Loading the version/u);
  },
};
export const Failed: Story = {
  args: {
    actions: { version: { get: failsAs("unexpected"), update: fails } },
  },
  play: async () => {
    await screen.findByRole("button", { name: /^(再試一次|Try again)$/u });
  },
};
export const NotFound: Story = {
  args: { actions: { version: { get: failsAs("notFound"), update: fails } } },
  play: async () => {
    await screen.findByText(/找不到這個版本|cannot find this version/u);
  },
};
export const Editing: Story = {
  play: async () => {
    await edit();
    await screen.findByRole("textbox", { name: number });
  },
};
export const PanelEditing: Story = { ...Editing, args: { isPanel: true } };
export const Invalid: Story = {
  play: async () => {
    await edit();
    await retype(number, "0");
    await retype(/^(調|Key)/u, "H");
    await retype(/^(拍號|Time signature)/u, "3/5");
    await retype(/^BPM/u, "fast");
    await save();
    await screen.findByText(/6\/8/u);
  },
};
export const NumberTaken: Story = {
  args: {
    actions: {
      version: {
        get: library.version.get,
        update: failsAs("catalogNumberTaken"),
      },
    },
  },
  play: async () => {
    await edit();
    await retype(number, "102");
    await save();
    await screen.findByText(/已使用這個編號|Another version/u);
  },
};
export const Stale: Story = {
  args: {
    actions: {
      version: { get: library.version.get, update: failsAs("conflict") },
    },
  },
  play: async () => {
    await edit();
    await retype(/^BPM/u, "80");
    await save();
    await screen.findByRole("button", { name: /^(重新載入|Reload)$/u });
  },
};
