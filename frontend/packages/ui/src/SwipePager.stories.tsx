import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, screen, userEvent, waitFor } from "storybook/test";
import { dark } from "./play";
import { expectFocusTarget, holdPress, hover } from "./storyChecks";
import { SwipePager, type SwipePagerProps } from "./SwipePager";
import { text } from "./storyText";

type Song = Readonly<{ id: string; title: string }>;

const songs: readonly Song[] = [
  { id: "grace", title: "Amazing Grace" },
  { id: "holy", title: "Holy, Holy, Holy" },
  { id: "faithful", title: "Great Is Thy Faithfulness" },
];

const indexText = (index: number): string =>
  text(`索引 ${index}`, `Index ${index}`);

function Paged(args: Readonly<SwipePagerProps<Song>>) {
  const [index, setIndex] = useState(args.index);
  return (
    <div className="flex h-80 max-w-md flex-col gap-2">
      <SwipePager {...args} index={index} onIndexChange={setIndex} />
      <p className="text-fs-xs text-ink-mute">{indexText(index)}</p>
    </div>
  );
}

const meta = {
  component: SwipePager,
  args: {
    "aria-label": text("歌單", "Playlist"),
    items: songs,
    index: 0,
    onIndexChange: () => undefined,
    pageLabel: (position, count) =>
      text(`第 ${position} 首，共 ${count} 首`, `${position} of ${count}`),
    children: (song) => (
      <div className="flex size-full items-center justify-center bg-paper-soft text-fs-xl text-ink">
        {song.title}
      </div>
    ),
  },
  render: (args) => <Paged {...args} />,
} satisfies Meta<typeof SwipePager<Song>>;

export default meta;
type Story = StoryObj<typeof meta>;

const marker = (name: string) => () => screen.getByRole("tab", { name });
const track = (): HTMLElement => {
  const element = screen.getByRole("tabpanel").parentElement;
  if (element === null) throw new Error("the track is missing");
  return element;
};

const expectOn = async (index: number, label: string) =>
  waitFor(async () => {
    await expect(screen.getByText(indexText(index))).toBeInTheDocument();
    await expect(screen.getByRole("status")).toHaveTextContent(label);
  });

export const Default: Story = {};
export const Dark: Story = dark;

export const Second: Story = { args: { index: 1 } };

export const Hovered: Story = {
  play: () => hover(marker(text("第 2 首，共 3 首", "2 of 3"))),
};
export const Pressed: Story = {
  play: () => holdPress(marker(text("第 2 首，共 3 首", "2 of 3"))),
};

export const Disabled: Story = {
  args: { isDisabled: true },
  play: async () => {
    await expect(marker(text("第 2 首，共 3 首", "2 of 3"))()).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await expect(getComputedStyle(track()).overflowX).toBe("hidden");
    const element = track();
    element.scrollBy({ left: element.clientWidth, behavior: "instant" });
    await waitFor(async () => expect(element.scrollLeft).toBe(0));
    await expect(screen.getByText(indexText(0))).toBeInTheDocument();
  },
};

export const Keyboard: Story = {
  tags: ["!dev"],
  play: async () => {
    await userEvent.tab();
    await expect(marker(text("第 1 首，共 3 首", "1 of 3"))()).toHaveFocus();
    await expectFocusTarget();
    await userEvent.keyboard("{ArrowRight}");
    await expectOn(1, text("第 2 首，共 3 首", "2 of 3"));
    await expect(marker(text("第 2 首，共 3 首", "2 of 3"))()).toHaveFocus();
    await expectFocusTarget();
    await userEvent.keyboard("{ArrowRight}");
    await expectOn(2, text("第 3 首，共 3 首", "3 of 3"));
    await userEvent.keyboard("{ArrowLeft}");
    await expectOn(1, text("第 2 首，共 3 首", "2 of 3"));
  },
};

// A swipe scrolls the pager natively and the browser snaps it to a page. The story scrolls the pager by part of a
// page, as a finger leaves it, and checks that it snaps to the next page and reports it as the arrow key does.
// The arrow keys on a focused page scroll the pager natively, and focus moves to the new page. A script's key events
// do not scroll, so the story scrolls the pager as the browser does.
export const PageKeys: Story = {
  tags: ["!dev"],
  play: async () => {
    await userEvent.tab();
    await userEvent.tab();
    await expect(screen.getByRole("tabpanel")).toHaveFocus();
    const element = track();
    element.scrollBy({ left: element.clientWidth, behavior: "instant" });
    await expectOn(1, text("第 2 首，共 3 首", "2 of 3"));
    await waitFor(async () =>
      expect(screen.getByRole("tabpanel")).toHaveFocus(),
    );
    await expect(screen.getByRole("tabpanel")).toHaveTextContent(
      "Holy, Holy, Holy",
    );
  },
};

export const Swipe: Story = {
  tags: ["!dev"],
  play: async () => {
    const element = track();
    element.scrollBy({ left: element.clientWidth * 0.6, behavior: "instant" });
    await expectOn(1, text("第 2 首，共 3 首", "2 of 3"));
    await waitFor(async () =>
      expect(element.scrollLeft).toBe(element.clientWidth),
    );
    await expect(marker(text("第 2 首，共 3 首", "2 of 3"))()).toHaveAttribute(
      "aria-selected",
      "true",
    );
  },
};

// Regression for issue #118: a fast swipe passed the next page before the browser stopped at it, and turned two pages.
export const FastSwipe: Story = {
  tags: ["!dev"],
  play: async () => {
    const element = track();
    element.scrollBy({ left: element.clientWidth * 1.6, behavior: "instant" });
    await expectOn(1, text("第 2 首，共 3 首", "2 of 3"));
    await expect(element.scrollLeft).toBe(element.clientWidth);
  },
};

// Regression for issue #159: the pager always showed its markers, which the prototype does not have.
export const WithoutMarkers: Story = {
  args: { hasMarkers: false },
  play: async () => {
    await expect(screen.queryByRole("tab")).toBeNull();
    const page = screen.getByRole("tabpanel", {
      name: text("第 1 首，共 3 首", "1 of 3"),
    });
    await expect(page.getBoundingClientRect().height).toBe(
      track().parentElement?.getBoundingClientRect().height,
    );
    await userEvent.tab();
    await expect(page).toHaveFocus();
    const element = track();
    element.scrollBy({ left: element.clientWidth, behavior: "instant" });
    await expectOn(1, text("第 2 首，共 3 首", "2 of 3"));
  },
};
