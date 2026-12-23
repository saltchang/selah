import type { Meta, StoryObj } from "@storybook/react-vite";
import { Flag, PenLine, Plus } from "lucide-react";
import { ActivityList } from "./ActivityList";
import { expect, screen, within } from "storybook/test";
import { Card } from "./Card";
import { dark } from "./play";
import { closest, expectMeasures } from "./storyChecks";
import { text } from "./storyText";

const meta = {
  component: ActivityList,
  args: {
    "aria-label": text("最近的動態", "Recent activity"),
    events: [
      {
        id: "e1",
        icon: Plus,
        tone: "gold",
        text: text(
          "Grace Lin 新增了 Amazing Grace",
          "Grace Lin added Amazing Grace",
        ),
        meta: text("鋼琴版 · D", "Piano version · D"),
        time: { dateTime: "2026-12-16T09:30:00+08:00", label: "09:30" },
      },
      {
        id: "e2",
        icon: PenLine,
        text: text(
          "Aaron Wu 修改了 Holy, Holy, Holy 的歌詞",
          "Aaron Wu edited the lyrics of Holy, Holy, Holy",
        ),
        time: {
          dateTime: "2026-12-15T18:02:00+08:00",
          label: text("昨天", "Yesterday"),
        },
      },
      {
        id: "e3",
        icon: Flag,
        tone: "danger",
        text: text(
          "Esther Chen 回報和弦有錯",
          "Esther Chen reported a wrong chord",
        ),
        meta: text(
          "Be Thou My Vision · 第 2 節",
          "Be Thou My Vision · verse 2",
        ),
        time: {
          dateTime: "2026-12-12T20:15:00+08:00",
          label: text("12 月 12 日", "Dec 12"),
        },
      },
    ],
  },
  render: (args) => (
    <div className="max-w-lg">
      <ActivityList {...args} />
    </div>
  ),
} satisfies Meta<typeof ActivityList>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Dark: Story = dark;

// Issue #159: in the prototype's dashboard, a circle in the color of the event holds the icon, and the lines between
// the events reach the edges of the card.
export const Tones: Story = {
  render: (args) => (
    <div className="max-w-lg">
      <Card padding="none">
        <ActivityList {...args} />
      </Card>
    </div>
  ),
  play: async () => {
    const item = (index: number) => () =>
      screen.getAllByRole("listitem")[index] ?? document.body;
    const iconOf = (index: number) => () =>
      item(index)().querySelector(".selah-activity-icon") ?? document.body;
    const circle = { width: 22, height: 22, borderRadius: 999 };
    await expectMeasures(iconOf(0), {
      ...circle,
      color: "gold",
      borderColor: "gold",
    });
    await expectMeasures(iconOf(1), {
      ...circle,
      color: "ink-soft",
      borderColor: "line",
    });
    await expectMeasures(iconOf(2), {
      ...circle,
      color: "danger",
      borderColor: "danger",
    });
    await expectMeasures(item(0), {
      paddingInline: 20,
      gap: 14,
      borderBottomWidth: 1,
    });
    await expectMeasures(closest(item(0), ".selah-card"), { paddingInline: 0 });
  },
};
export const TonesDark: Story = { ...Tones, ...dark };

// Issue #159: the prototype's list of open reports has the kind of the report at the start of each row.
export const WithBadge: Story = {
  args: {
    "aria-label": text("待處理的回報", "Open reports"),
    events: [
      {
        id: "r1",
        badge: {
          children: text("缺少樂譜", "Missing score"),
          tone: "gold-soft",
        },
        text: <b>Amazing Grace</b>,
        meta: text(
          "樂譜少了第 2 頁。",
          "The second page of the score is missing.",
        ),
        time: { dateTime: "2026-12-16T09:30:00+08:00", label: "09:30" },
      },
      {
        id: "r2",
        badge: { children: text("錯字", "Typo"), tone: "danger-soft" },
        text: <b>Be Thou My Vision</b>,
        meta: text("第 2 節有一行重複。", "Verse 2 repeats a line."),
        time: {
          dateTime: "2026-12-12T20:15:00+08:00",
          label: text("12 月 12 日", "Dec 12"),
        },
      },
    ],
  },
  play: async () => {
    const [first] = screen.getAllByRole("listitem");
    const report = within(first ?? document.body);
    const left = (text: string) =>
      report.getByText(text).getBoundingClientRect().left;
    await expect(left("Amazing Grace")).toBe(
      left(
        text("樂譜少了第 2 頁。", "The second page of the score is missing."),
      ),
    );
    await expect(left(text("缺少樂譜", "Missing score"))).toBeLessThan(
      left("Amazing Grace"),
    );
    await expectMeasures(() => screen.getByText(text("錯字", "Typo")), {
      color: "danger",
      backgroundColor: "danger-soft",
      borderColor: "transparent",
    });
  },
};
export const WithBadgeDark: Story = { ...WithBadge, ...dark };
