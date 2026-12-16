import type { Meta, StoryObj } from "@storybook/react-vite";
import { Flag, PenLine, Plus } from "lucide-react";
import { ActivityList } from "./ActivityList";
import { dark } from "./play";

const meta = {
  component: ActivityList,
  args: {
    "aria-label": "Recent activity",
    events: [
      {
        id: "e1",
        icon: Plus,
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
