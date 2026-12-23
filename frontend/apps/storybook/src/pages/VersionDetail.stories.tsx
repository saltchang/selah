import type { Meta, StoryObj } from "@storybook/react-vite";
import { screen, spyOn, userEvent } from "storybook/test";
import { fails, page, peopleWith } from "./page";
import {
  failsAs,
  library,
  offlineCopy,
  ok,
  version,
  VersionPage,
  withVersion,
  work,
} from "./versionPage";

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
    actions: withVersion({
      language: null,
      key: null,
      timeSignature: null,
      bpm: null,
      copyright: null,
      lyrics: [],
      scoreFiles: [],
    }),
  },
};
/** The copy on the device, which has every field of the version. */
export const Offline: Story = {
  args: { actions: offlineCopy },
  beforeEach: () => {
    spyOn(navigator, "onLine", "get").mockReturnValue(false);
  },
};
export const Loading: Story = {
  args: {
    actions: {
      version: {
        get: () => new Promise(() => undefined),
        create: fails,
        update: fails,
        remove: fails,
      },
    },
  },
  play: async () => {
    await screen.findByText(/正在載入版本|Loading the version/u);
  },
};
export const Failed: Story = {
  args: {
    actions: {
      version: {
        get: failsAs("unexpected"),
        create: fails,
        update: fails,
        remove: fails,
      },
    },
  },
  play: async () => {
    await screen.findByRole("button", { name: /^(再試一次|Try again)$/u });
  },
};
export const NotFound: Story = {
  args: {
    actions: {
      version: {
        get: failsAs("notFound"),
        create: fails,
        update: fails,
        remove: fails,
      },
    },
  },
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
        create: fails,
        update: failsAs("catalogNumberTaken"),
        remove: fails,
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
      version: {
        get: library.version.get,
        create: fails,
        update: failsAs("conflict"),
        remove: fails,
      },
    },
  },
  play: async () => {
    await edit();
    await retype(/^BPM/u, "80");
    await save();
    await screen.findByRole("button", { name: /^(重新載入|Reload)$/u });
  },
};

/** A version that is not the only one of its work, which an administrator can delete. */
export const DeleteQuestion: Story = {
  args: {
    actions: {
      role: () => ok("administrator" as const),
      version: {
        ...library.version,
        get: () => ok({ work: { ...work, versionCount: 2 }, version }),
      },
    },
  },
  play: async () => {
    await press(/^(刪除|Delete)$/u);
    await screen.findByRole("alertdialog");
  },
};
