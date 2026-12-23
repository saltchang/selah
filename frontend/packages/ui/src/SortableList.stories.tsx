import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, screen, userEvent, waitFor } from "storybook/test";
import { GridListItem } from "./GridList";
import { dark } from "./play";
import {
  SortableList,
  type SortableItem,
  type SortableListProps,
} from "./SortableList";
import {
  expectFocusRing,
  expectFocusTarget,
  expectMeasures,
} from "./storyChecks";
import { text } from "./storyText";

const songs: readonly SortableItem[] = [
  { id: "grace", textValue: "Amazing Grace" },
  { id: "holy", textValue: "Holy, Holy, Holy" },
  { id: "faithful", textValue: "Great Is Thy Faithfulness" },
  { id: "soul", textValue: "It Is Well with My Soul" },
];

function Reorderable(args: Readonly<SortableListProps<SortableItem>>) {
  const [items, setItems] = useState(args.items);
  return (
    <div className="h-80 max-w-md">
      <SortableList {...args} items={items} onReorder={setItems} />
    </div>
  );
}

const meta = {
  component: SortableList,
  tags: ["untranslated"],
  args: {
    "aria-label": text("歌單", "Playlist"),
    items: songs,
    onReorder: () => undefined,
    movedMessage: (item, position, count) =>
      text(
        `${item.textValue}，第 ${position} 首，共 ${count} 首`,
        `${item.textValue}, ${position} of ${count}`,
      ),
    children: (item) => (
      <GridListItem key={item.id} id={item.id}>
        {item.textValue}
      </GridListItem>
    ),
  },
  render: (args) => <Reorderable {...args} />,
} satisfies Meta<typeof SortableList<SortableItem>>;

export default meta;
type Story = StoryObj<typeof meta>;

const row = (name: string) => screen.getByRole("row", { name });
const expectOrder = async (...names: readonly string[]) =>
  waitFor(async () =>
    expect(screen.getAllByRole("row")).toEqual(names.map(row)),
  );

// In a keyboard drag, React Aria moves focus to the next drop target some frames after the key, and the next key acts
// on the focused target.
const pressAndMoveFocus = async (key: string) => {
  const before = document.activeElement;
  await userEvent.keyboard(key);
  await waitFor(() => expect(before).not.toHaveFocus());
};

export const Default: Story = {};
export const Dark: Story = dark;

// Issue #159: the songs of a playlist have no frame around them.
export const Plain: Story = {
  args: { variant: "plain" },
  play: async () => {
    await expectMeasures(() => screen.getByRole("grid"), {
      backgroundColor: "transparent",
      borderBottomWidth: 0,
    });
    await expectMeasures(() => row("Amazing Grace"), {
      gap: 12,
      paddingInline: 12,
      borderRadius: 6,
    });
  },
};
export const PlainDark: Story = { ...Plain, ...dark };

export const Hovered: Story = {
  play: async () => {
    await userEvent.hover(row("Amazing Grace"));
  },
};

export const Pressed: Story = {
  play: async () => {
    await userEvent.pointer({
      keys: "[MouseLeft>]",
      target: row("Amazing Grace"),
    });
  },
};

export const Disabled: Story = { args: { disabledKeys: ["holy"] } };

export const Keyboard: Story = {
  tags: ["!dev"],
  play: async () => {
    await userEvent.tab();
    await expect(row("Amazing Grace")).toHaveFocus();
    await expectFocusTarget();
    await userEvent.keyboard("{ArrowRight}");
    // React Aria Components lets the pointer drag the whole row, so the row, not the drag Button, takes the tap.
    await expectFocusRing(() =>
      screen.getByRole("button", { name: /Amazing Grace/u }),
    );
    await pressAndMoveFocus("{Enter}");
    await pressAndMoveFocus("{ArrowDown}");
    await userEvent.keyboard("{Enter}");
    await expectOrder(
      "Holy, Holy, Holy",
      "Amazing Grace",
      "Great Is Thy Faithfulness",
      "It Is Well with My Soul",
    );
    await expect(screen.getByRole("status")).toHaveTextContent(
      text("Amazing Grace，第 2 首，共 4 首", "Amazing Grace, 2 of 4"),
    );
  },
};

export const Drag: Story = {
  tags: ["!dev"],
  play: async () => {
    // Chrome ignores the effects that a script sets on a DataTransfer outside a real drag, and React Aria reads them.
    const dataTransfer = Object.defineProperties(new DataTransfer(), {
      effectAllowed: { value: "all", writable: true },
      dropEffect: { value: "none", writable: true },
    });
    // Testing Library's fireEvent copies a DataTransfer without its data, so the story dispatches the browser's
    // DragEvent. React updates the drop target between events, so the story waits a frame after each one.
    const drag = async (
      type: "dragstart" | "dragenter" | "dragover" | "drop" | "dragend",
      name: string | undefined,
      y: number,
    ) => {
      const target = name === undefined ? screen.getByRole("grid") : row(name);
      target.dispatchEvent(
        new DragEvent(type, {
          bubbles: true,
          cancelable: true,
          dataTransfer,
          clientX: target.getBoundingClientRect().left + 100,
          clientY: y,
        }),
      );
      await new Promise(requestAnimationFrame);
    };
    const below =
      row("Great Is Thy Faithfulness").getBoundingClientRect().bottom - 4;
    await drag("dragstart", "Amazing Grace", below);
    // React Aria finds the drop target on a dragover at a new point, as the pointer moves in a real drag.
    await drag("dragenter", undefined, below - 1);
    await drag("dragover", undefined, below);
    await drag("drop", undefined, below);
    await drag("dragend", "Amazing Grace", below);
    await expectOrder(
      "Holy, Holy, Holy",
      "Great Is Thy Faithfulness",
      "Amazing Grace",
      "It Is Well with My Soul",
    );
    await expect(screen.getByRole("status")).toHaveTextContent(
      text("Amazing Grace，第 3 首，共 4 首", "Amazing Grace, 3 of 4"),
    );
  },
};

export const English: Story = {
  tags: ["!dev"],
  globals: { locale: "en" },
  play: async () => {
    await expect(
      screen.getByRole("button", { name: /^Drag Amazing Grace/u }),
    ).toBeInTheDocument();
  },
};

export const TraditionalChinese: Story = {
  tags: ["!dev"],
  globals: { locale: "zh-Hant-TW" },
  play: async () => {
    await expect(
      screen.getByRole("button", { name: /^拖曳「Amazing Grace」/u }),
    ).toBeInTheDocument();
  },
};
