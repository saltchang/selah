import type { Meta, StoryObj } from "@storybook/react-vite";
import { screen } from "storybook/test";
import { dark } from "./play";
import { QrCode } from "./QrCode";
import { expectMeasures } from "./storyChecks";
import { text } from "./storyText";

const meta = {
  component: QrCode,
  args: {
    value: "https://selah.example.org/",
    label: text("網址的 QR code", "QR code of the URL"),
  },
  play: async () => {
    await expectMeasures(
      () =>
        screen.getByRole("img", {
          name: text("網址的 QR code", "QR code of the URL"),
        }),
      { width: 192, height: 192 },
    );
  },
} satisfies Meta<typeof QrCode>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
/** The code keeps its light background, because scanners need it. */
export const DefaultDark: Story = { ...dark };
