import { Button } from "@selah/ui/Button";
import { dark, viewport } from "@selah/ui/play";
import {
  closest,
  expectFocusRing,
  expectFocusTarget,
  expectTarget,
} from "@selah/ui/storyChecks";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import type { Key } from "react-aria-components";
import { expect, screen, userEvent, waitFor } from "storybook/test";
import {
  LibraryPicker,
  type LibraryPickerProps,
  type PickerWork,
} from "./LibraryPicker";

const works: readonly PickerWork[] = [
  {
    id: "w1",
    title: "Amazing Grace",
    subtitle: "John Newton",
    versions: [
      { id: "v1", label: "Piano · English", meta: "D · PDF" },
      { id: "v2", label: "Guitar · 華語", meta: "C · Chords" },
    ],
  },
  {
    id: "w2",
    title: "Be Thou My Vision",
    subtitle: "Irish hymn",
    versions: [{ id: "v3", label: "Piano · English", meta: "Eb · PDF" }],
  },
];

function Picker(props: Readonly<LibraryPickerProps>) {
  const [query, setQuery] = useState(props.search.value);
  const [keys, setKeys] = useState<readonly Key[]>(props.selectedKeys);
  const [isOpen, setOpen] = useState(props.isOpen);
  return (
    <>
      <Button onPress={() => setOpen(true)}>Add songs</Button>
      <LibraryPicker
        {...props}
        isOpen={isOpen}
        onOpenChange={setOpen}
        search={{ ...props.search, value: query, onChange: setQuery }}
        works={props.works.filter(({ title }) =>
          title.toLowerCase().includes(query.toLowerCase()),
        )}
        selectedKeys={keys}
        onSelectionChange={setKeys}
      />
    </>
  );
}

const meta = {
  component: LibraryPicker,
  args: {
    title: "Add from the library",
    isOpen: true,
    onOpenChange: () => undefined,
    search: {
      label: "Search the library",
      value: "",
      onChange: () => undefined,
    },
    works,
    pick: "version",
    selectedKeys: ["v1"],
    onSelectionChange: () => undefined,
    empty: (
      <p className="py-6 text-center text-fs-sm text-ink-mute">
        No works match.
      </p>
    ),
    doneLabel: "Done",
  },
  render: (args: Readonly<LibraryPickerProps>) => <Picker {...args} />,
} satisfies Meta<typeof LibraryPicker>;

export default meta;
type Story = StoryObj<typeof meta>;

// At the md breakpoint and wider, the picker is a Dialog; below it, a Sheet from the bottom edge.
export const Wide: Story = {
  ...viewport(1200),
  play: async () => {
    const dialog = await screen.findByRole("dialog", {
      name: "Add from the library",
    });
    await expect(dialog.getBoundingClientRect().bottom).toBeLessThan(
      innerHeight,
    );
  },
};
export const WideDark: Story = {
  ...Wide,
  globals: { ...Wide.globals, ...dark.globals },
};

export const Narrow: Story = {
  ...viewport(767),
  play: async () => {
    const sheet = await screen.findByRole("dialog", {
      name: "Add from the library",
    });
    await waitFor(() =>
      expect(sheet.getBoundingClientRect().bottom).toBe(innerHeight),
    );
    await expect(sheet.getBoundingClientRect().width).toBe(innerWidth);
  },
};
export const NarrowDark: Story = {
  ...Narrow,
  globals: { ...Narrow.globals, ...dark.globals },
};

export const Works: Story = {
  ...viewport(1200),
  args: { pick: "work", selectedKeys: ["w2"] },
};
export const WorksDark: Story = {
  ...Works,
  globals: { ...Works.globals, ...dark.globals },
};

export const Empty: Story = {
  ...viewport(1200),
  args: {
    search: {
      label: "Search the library",
      value: "zzz",
      onChange: () => undefined,
    },
  },
};
export const EmptyDark: Story = {
  ...Empty,
  globals: { ...Empty.globals, ...dark.globals },
};

const expand = async (name: string) =>
  screen.findByRole("button", {
    name: (accessibleName: string) => accessibleName.includes(name),
  });

export const Hovered: Story = {
  ...viewport(1200),
  play: async () => {
    await userEvent.hover(await expand("Amazing Grace"));
  },
};

export const Pressed: Story = {
  ...viewport(1200),
  play: async () => {
    await userEvent.pointer({
      keys: "[MouseLeft>]",
      target: await expand("Amazing Grace"),
    });
  },
};

export const Disabled: Story = {
  ...viewport(1200),
  args: { pick: "work", selectedKeys: [], disabledKeys: ["w1"] },
  play: async () => {
    const row = await screen.findByRole("row", { name: /Amazing Grace/ });
    await expect(row).toHaveAttribute("aria-disabled", "true");
  },
};

// Only the keyboard searches, expands a work and picks a version.
export const Keyboard: Story = {
  tags: ["!dev"],
  ...viewport(1200),
  play: async () => {
    const dialog = await screen.findByRole("dialog", {
      name: "Add from the library",
    });
    await waitFor(() => expect(dialog).toHaveFocus());
    await userEvent.tab();
    const search = screen.getByRole("searchbox", {
      name: "Search the library",
    });
    await expect(search).toHaveFocus();
    const field = closest(() => search, '[role="group"]');
    await expectFocusRing(field);
    // The dialog zooms in as it opens.
    await waitFor(async () => expectTarget(field));
    await userEvent.keyboard("vision");
    await userEvent.tab();
    const work = await expand("Be Thou My Vision");
    await expect(work).toHaveFocus();
    await expectFocusTarget();
    await userEvent.keyboard("{Enter}");
    await expect(work).toHaveAttribute("aria-expanded", "true");
    await userEvent.tab();
    const version = screen.getByRole("row", { name: /Piano · English/ });
    await expect(version).toHaveFocus();
    await expectFocusTarget();
    await userEvent.keyboard(" ");
    await expect(version).toHaveAttribute("aria-selected", "true");
  },
};

// React Aria Components name the clear button of the search field in the locale of the Storybook toolbar.
const clearName = (locale: string, name: string): Story => ({
  globals: { ...viewport(1200).globals, locale },
  args: {
    search: {
      label: "Search the library",
      value: "grace",
      onChange: () => undefined,
    },
  },
  play: async () => {
    const clear = await screen.findByRole("button", { name });
    await waitFor(() => expect(clear).toBeVisible());
  },
});

export const English: Story = {
  tags: ["!dev"],
  ...clearName("en", "Clear search"),
};
export const TraditionalChinese: Story = {
  tags: ["!dev"],
  ...clearName("zh-Hant-TW", "清除搜尋條件"),
};
