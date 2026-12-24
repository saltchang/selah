import type { Meta, StoryObj } from "@storybook/react-vite";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { useState } from "react";
import { screen, userEvent } from "storybook/test";
import type { LibraryActions } from "web/ui/MusicWorkList";
import { clientRouter } from "web/ui/routes";
import {
  fails,
  membership,
  page,
  passkeys,
  reauthentication,
  succeeds,
  totp,
} from "./page";
import { library, ok, work } from "./versionPage";

const nobody = { themes: [], people: [], nextCursor: null };
const found: LibraryActions["search"] = () =>
  ok({
    ...nobody,
    items: [{ work: { ...work, subtitle: null }, versions: [] }],
  });

/** The client at the URL that adds a work, with its own frame and routes. */
function NewWorkPage({
  actions,
}: Readonly<{ actions: Partial<LibraryActions> }>) {
  const [router] = useState(() =>
    clientRouter({
      library: {
        ...library,
        role: () => ok("administrator" as const),
        search: found,
        suggest: fails,
        ...actions,
      },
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
  const [history] = useState(() =>
    createMemoryHistory({ initialEntries: ["/works/new"] }),
  );
  return <RouterProvider router={router} history={history} />;
}

const typeTitle = async (title: string) =>
  userEvent.type(
    await screen.findByRole("textbox", { name: /^(標題|Title)/u }),
    title,
  );
const create = async () =>
  userEvent.click(
    await screen.findByRole("button", { name: /^(建立作品|Create work)$/u }),
  );

const meta = {
  title: "Pages/NewMusicWork",
  component: NewWorkPage,
  parameters: page.parameters,
  loaders: page.loaders,
  args: { actions: {} },
  play: async () => {
    await typeTitle(work.title);
    await screen.findByRole("link", { name: work.title });
  },
} satisfies Meta<typeof NewWorkPage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Untouched: Story = {
  play: async () => {
    await screen.findByRole("textbox", { name: /^(標題|Title)/u });
  },
};

export const Loading: Story = {
  args: { actions: { search: () => new Promise(() => undefined) } },
  play: async () => {
    await typeTitle(work.title);
    await screen.findByText(/^(正在尋找標題相同|Looking for works)/u);
  },
};

export const LoadFailed: Story = {
  args: { actions: { search: fails } },
  play: async () => {
    await typeTitle(work.title);
    await screen.findByText(/^(selah 無法檢查|selah cannot check)/u);
  },
};

export const Empty: Story = {
  args: { actions: { search: () => ok({ ...nobody, items: [] }) } },
  play: async () => {
    await typeTitle("示範新詩歌");
    await screen.findByText(/^(沒有標題相同|No work has the same)/u);
  },
};

export const Invalid: Story = {
  play: async () => {
    await create();
    await screen.findByText(/^(請輸入|Enter).*200/u);
  },
};

export const CreateFailed: Story = {
  args: { actions: { create: fails } },
  play: async () => {
    await typeTitle(work.title);
    await create();
    await screen.findByRole("alert");
  },
};
