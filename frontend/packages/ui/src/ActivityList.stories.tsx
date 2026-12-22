import type { Meta, StoryObj } from "@storybook/react-vite";
import { Flag, PenLine, Plus } from "lucide-react";
import { ActivityList } from "./ActivityList";
import { expect, screen, within } from "storybook/test";
import { Card } from "./Card";
import { dark } from "./play";
import { closest, expectMeasures } from "./storyChecks";

const meta = {
  component: ActivityList,
  args: {
    "aria-label": "Recent activity",
    events: [
      {
        id: "e1",
        icon: Plus,
        tone: "gold",
        text: "Grace Lin added Amazing Grace",
        meta: "Piano version · D",
        time: { dateTime: "2026-12-16T09:30:00+08:00", label: "09:30" },
      },
      {
        id: "e2",
        icon: PenLine,
        text: "Aaron Wu edited the lyrics of Holy, Holy, Holy",
        time: { dateTime: "2026-12-15T18:02:00+08:00", label: "Yesterday" },
      },
      {
        id: "e3",
        icon: Flag,
        tone: "danger",
        text: "Esther Chen reported a wrong chord",
        meta: "Be Thou My Vision · verse 2",
        time: { dateTime: "2026-12-12T20:15:00+08:00", label: "Dec 12" },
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
export const Issue159Tones: Story = {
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
export const Issue159TonesDark: Story = { ...Issue159Tones, ...dark };

// Issue #159: the prototype's list of open reports has the kind of the report at the start of each row.
export const Issue159Badge: Story = {
  args: {
    "aria-label": "Open reports",
    events: [
      {
        id: "r1",
        badge: { children: "Missing score", tone: "gold-soft" },
        text: <b>Amazing Grace</b>,
        meta: "The second page of the score is missing.",
        time: { dateTime: "2026-12-16T09:30:00+08:00", label: "09:30" },
      },
      {
        id: "r2",
        badge: { children: "Typo", tone: "danger-soft" },
        text: <b>Be Thou My Vision</b>,
        meta: "Verse 2 repeats a line.",
        time: { dateTime: "2026-12-12T20:15:00+08:00", label: "Dec 12" },
      },
    ],
  },
  play: async () => {
    const [first] = screen.getAllByRole("listitem");
    const report = within(first ?? document.body);
    const left = (text: string) =>
      report.getByText(text).getBoundingClientRect().left;
    await expect(left("Amazing Grace")).toBe(
      left("The second page of the score is missing."),
    );
    await expect(left("Missing score")).toBeLessThan(left("Amazing Grace"));
    await expectMeasures(() => screen.getByText("Typo"), {
      color: "danger",
      backgroundColor: "danger-soft",
      borderColor: "transparent",
    });
  },
};
export const Issue159BadgeDark: Story = { ...Issue159Badge, ...dark };
