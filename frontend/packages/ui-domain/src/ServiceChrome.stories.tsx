import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button } from "@selah/ui/Button";
import { Icon } from "@selah/ui/Icon";
import { dark } from "@selah/ui/play";
import { expectFocusTarget, holdPress, hover } from "@selah/ui/storyChecks";
import { SwipePager } from "@selah/ui/SwipePager";
import { ChevronLeft, ChevronRight, Moon, X } from "lucide-react";
import { useState } from "react";
import { expect, screen, userEvent, waitFor } from "storybook/test";
import { LyricSection } from "./LyricSection";
import { ServiceChrome } from "./ServiceChrome";
import { ServiceProgress } from "./ServiceProgress";

type Song = Readonly<{ id: string; title: string; key: string }>;

const songs: readonly Song[] = [
  { id: "grace", title: "Amazing Grace", key: "G" },
  { id: "holy", title: "Holy, Holy, Holy", key: "D" },
  { id: "faithful", title: "Great Is Thy Faithfulness", key: "D" },
];

// Service mode of a playlist, as the screen of #118 composes it: the bars over a SwipePager of the songs.
function Playlist() {
  const [index, setIndex] = useState(0);
  const song = songs[index] ?? songs[0];
  const count = songs.length;
  return (
    <div className="h-dvh">
      <ServiceChrome
        eyebrow="Service mode · Lyrics"
        title={song?.title ?? ""}
        subtitle={`${song?.key ?? ""} · 4/4 · 72`}
        start={
          <Button variant="icon" aria-label="Leave service mode">
            <Icon icon={X} />
          </Button>
        }
        end={
          <Button variant="icon" aria-label="Dark theme">
            <Icon icon={Moon} />
          </Button>
        }
        footer={
          <div className="flex items-center gap-2">
            <Button
              variant="icon"
              aria-label="Previous song"
              isDisabled={index === 0}
              onPress={() => setIndex(index - 1)}
            >
              <Icon icon={ChevronLeft} />
            </Button>
            <ServiceProgress
              aria-label="Playlist progress"
              position={index + 1}
              count={count}
              valueText={`Song ${index + 1} of ${count}`}
            />
            <Button
              variant="icon"
              aria-label="Next song"
              isDisabled={index === count - 1}
              onPress={() => setIndex(index + 1)}
            >
              <Icon icon={ChevronRight} />
            </Button>
          </div>
        }
      >
        <SwipePager
          aria-label="Playlist"
          items={songs}
          index={index}
          onIndexChange={setIndex}
          pageLabel={(position, total) => `Song ${position} of ${total}`}
        >
          {(item) => (
            <div className="px-6 py-32">
              <LyricSection
                size="service"
                label="Verse 1"
                lines={[
                  { lyric: item.title },
                  { lyric: "Praise to the Lord, the Almighty" },
                ]}
              />
              <LyricSection
                size="service"
                kind="chorus"
                label="Chorus"
                lines={[{ lyric: "Holy, holy, holy" }]}
              />
            </div>
          )}
        </SwipePager>
      </ServiceChrome>
    </div>
  );
}

const meta = {
  component: ServiceChrome,
  args: { title: "Amazing Grace", children: <div /> },
  parameters: { layout: "fullscreen" },
  render: () => <Playlist />,
} satisfies Meta<typeof ServiceChrome>;

export default meta;
type Story = StoryObj<typeof meta>;

const leave = () => screen.getByRole("button", { name: "Leave service mode" });

// The bar at the top, which holds the title.
const topBar = (): HTMLElement => {
  const element = screen.getByRole("heading").parentElement?.parentElement;
  if (element == null) throw new Error("the top bar is missing");
  return element;
};

const expectOpacity = async (opacity: string) =>
  waitFor(
    async () => expect(getComputedStyle(topBar()).opacity).toBe(opacity),
    {
      timeout: 5000,
    },
  );

export const Default: Story = {};
export const Dark: Story = dark;

export const Hovered: Story = { play: () => hover(leave) };
export const Pressed: Story = { play: () => holdPress(leave) };

// The previous Button is disabled on the first song.
export const Disabled: Story = {
  play: async () => {
    await expect(
      screen.getByRole("button", { name: "Previous song" }),
    ).toBeDisabled();
  },
};

export const Keyboard: Story = {
  play: async () => {
    await userEvent.tab();
    await expect(leave()).toHaveFocus();
    await expectFocusTarget();
    await userEvent.tab();
    await expectFocusTarget();
    await userEvent.tab();
    await expect(
      screen.getByRole("tab", { name: "Song 1 of 3" }),
    ).toHaveFocus();
    await userEvent.tab();
    await expect(screen.getByRole("tabpanel")).toHaveFocus();
    await userEvent.tab();
    await expect(
      screen.getByRole("button", { name: "Next song" }),
    ).toHaveFocus();
    await expectFocusTarget();
    await userEvent.keyboard("{Enter}");
    await waitFor(async () =>
      expect(screen.getByRole("heading")).toHaveTextContent("Holy, Holy, Holy"),
    );
  },
};

export const ShowOnKey: Story = {
  play: async () => {
    await expectOpacity("0");
    await userEvent.keyboard("a");
    await expectOpacity("1");
  },
};

export const ShowOnTap: Story = {
  play: async () => {
    await expectOpacity("0");
    await userEvent.pointer({
      keys: "[TouchA]",
      target: screen.getByRole("tabpanel"),
    });
    await expectOpacity("1");
  },
};
