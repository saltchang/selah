import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button } from "@selah/ui/Button";
import { Icon } from "@selah/ui/Icon";
import { dark } from "@selah/ui/play";
import {
  closest,
  expectFocusTarget,
  expectMeasures,
  holdPress,
  hover,
} from "@selah/ui/storyChecks";
import { SwipePager } from "@selah/ui/SwipePager";
import { ChevronLeft, ChevronRight, Moon, X } from "lucide-react";
import { useState } from "react";
import { expect, screen, userEvent, waitFor } from "storybook/test";
import { LyricSection } from "./LyricSection";
import { ServiceChrome } from "./ServiceChrome";
import { ServiceCounter, ServiceProgress } from "./ServiceProgress";
import { text } from "@selah/ui/storyText";

type Song = Readonly<{ id: string; title: string; key: string }>;

const songs: readonly Song[] = [
  { id: "grace", title: "Amazing Grace", key: "G" },
  { id: "holy", title: "Holy, Holy, Holy", key: "D" },
  { id: "faithful", title: "Great Is Thy Faithfulness", key: "D" },
];

function Lyrics({ title }: Readonly<{ title: string }>) {
  return (
    <div className="px-6 py-32">
      <LyricSection
        size="service"
        label={text("第 1 節", "Verse 1")}
        lines={[
          { lyric: title },
          { lyric: "Praise to the Lord, the Almighty" },
        ]}
      />
      <LyricSection
        size="service"
        kind="chorus"
        label={text("副歌", "Chorus")}
        lines={[{ lyric: "Holy, holy, holy" }]}
      />
    </div>
  );
}

// Service mode of a playlist, as the screen of #118 composes it: the bars over a SwipePager of the songs.
function Playlist() {
  const [index, setIndex] = useState(0);
  const song = songs[index] ?? songs[0];
  const count = songs.length;
  return (
    <div className="h-dvh">
      <ServiceChrome
        eyebrow={text("服事模式 · 歌詞", "Service mode · Lyrics")}
        title={song?.title ?? ""}
        subtitle={[<b key="key">{song?.key}</b>, "· 4/4 · 72"]}
        start={
          <Button
            variant="icon"
            aria-label={text("離開服事模式", "Leave service mode")}
          >
            <Icon icon={X} />
          </Button>
        }
        end={
          <Button variant="icon" aria-label={text("深色主題", "Dark theme")}>
            <Icon icon={Moon} />
          </Button>
        }
        footer={
          <div className="flex flex-col gap-2">
            <ServiceProgress
              aria-label={text("歌單進度", "Playlist progress")}
              position={index + 1}
              count={count}
              valueText={text(
                `第 ${index + 1} 首，共 ${count} 首`,
                `Song ${index + 1} of ${count}`,
              )}
            />
            <div className="flex items-center justify-end gap-2">
              <Button
                variant="icon"
                aria-label={text("上一首", "Previous song")}
                isDisabled={index === 0}
                onPress={() => setIndex(index - 1)}
              >
                <Icon icon={ChevronLeft} />
              </Button>
              <ServiceCounter position={index + 1} count={count} />
              <Button
                variant="icon"
                aria-label={text("下一首", "Next song")}
                isDisabled={index === count - 1}
                onPress={() => setIndex(index + 1)}
              >
                <Icon icon={ChevronRight} />
              </Button>
            </div>
          </div>
        }
      >
        <SwipePager
          aria-label={text("歌單", "Playlist")}
          hasMarkers={false}
          items={songs}
          index={index}
          onIndexChange={setIndex}
          pageLabel={(position, total) =>
            text(
              `第 ${position} 首，共 ${total} 首`,
              `Song ${position} of ${total}`,
            )
          }
        >
          {(item) => <Lyrics title={item.title} />}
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

const leave = () =>
  screen.getByRole("button", {
    name: text("離開服事模式", "Leave service mode"),
  });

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

// Regression for issue #159: the footer took its own space, the title was off the middle when the two sides had
// different widths, and service mode had the colors of the other pages.
export const Default: Story = {
  play: async () => {
    const title = screen.getByRole("heading");
    await expect(
      Math.abs(middleOf(title.getBoundingClientRect()) - middleOf(header())),
    ).toBeLessThanOrEqual(1);
    await expectMeasures(() => title, {
      fontSize: isWide() ? "fs-lg" : "fs-sm",
      fontWeight: 500,
      color: "service-ink",
    });
    const root = closest(topBar, ".selah-service-chrome");
    await expectMeasures(root, { backgroundColor: "service-paper" });
    const page = screen.getByRole("tabpanel").getBoundingClientRect();
    await expect(page.height).toBe(root().getBoundingClientRect().height);
    // A tap on the faded edge of the footer reaches the lyrics.
    const next = screen.getByRole("button", {
      name: text("下一首", "Next song"),
    });
    const footer = closest(() => next, ".selah-service-chrome-footer")();
    const { left, top } = footer.getBoundingClientRect();
    await expect(
      screen
        .getByRole("tabpanel")
        .contains(document.elementFromPoint(left + 40, top + 4)),
    ).toBe(true);
    await expectMeasures(() => screen.getByText("G"), {
      color: "gold-text",
      fontWeight: 500,
    });
    await expectMeasures(
      () => screen.getByText(text("服事模式 · 歌詞", "Service mode · Lyrics")),
      {
        fontSize: 12,
        letterSpacing: 2.16,
        color: "service-ink-mute",
      },
    );
  },
};
export const Dark: Story = { ...Default, ...dark };

export const Hovered: Story = { play: () => hover(leave) };
export const Pressed: Story = { play: () => holdPress(leave) };

export const Disabled: Story = {
  tags: ["!dev"],
  play: async () => {
    await expect(
      screen.getByRole("button", { name: text("上一首", "Previous song") }),
    ).toBeDisabled();
  },
};

export const Keyboard: Story = {
  tags: ["!dev"],
  play: async () => {
    await userEvent.tab();
    await expect(leave()).toHaveFocus();
    await expectFocusTarget();
    await userEvent.tab();
    await expectFocusTarget();
    await userEvent.tab();
    await expect(screen.getByRole("tabpanel")).toHaveFocus();
    await userEvent.tab();
    await expect(
      screen.getByRole("button", { name: text("下一首", "Next song") }),
    ).toHaveFocus();
    await expectFocusTarget();
    await userEvent.keyboard("{Enter}");
    await waitFor(async () =>
      expect(screen.getByRole("heading")).toHaveTextContent("Holy, Holy, Holy"),
    );
  },
};

export const ShowOnKey: Story = {
  tags: ["!dev"],
  play: async () => {
    await expectOpacity("0");
    await userEvent.keyboard("a");
    await expectOpacity("1");
  },
};

export const ShowOnTap: Story = {
  tags: ["!dev"],
  play: async () => {
    await expectOpacity("0");
    await userEvent.pointer({
      keys: "[TouchA]",
      target: screen.getByRole("tabpanel"),
    });
    await expectOpacity("1");
  },
};

const header = () => topBar().getBoundingClientRect();
const middleOf = ({ left, width }: Readonly<DOMRect>) => left + width / 2;
const isWide = () =>
  matchMedia("(width >= 640px) and (orientation: landscape)").matches;

// Regression for issue #159: the title of a single version could not follow the Buttons before it.
export const TitleStart: Story = {
  tags: ["untranslated"],
  render: () => (
    <div className="h-80">
      <ServiceChrome
        titleAlign="start"
        title="Amazing Grace"
        start={
          <Button
            variant="icon-square"
            aria-label={text("離開服事模式", "Leave service mode")}
          >
            <Icon icon={X} />
          </Button>
        }
        end={
          <Button
            variant="icon-square"
            aria-label={text("深色主題", "Dark theme")}
          >
            <Icon icon={Moon} />
          </Button>
        }
      >
        <div />
      </ServiceChrome>
    </div>
  ),
  play: async () => {
    const title = screen.getByRole("heading");
    await expectMeasures(() => title, { textAlign: "start" });
    const gap =
      title.getBoundingClientRect().left -
      leave().getBoundingClientRect().right;
    await expect(gap).toBe(isWide() ? 12 : 8);
  },
};
