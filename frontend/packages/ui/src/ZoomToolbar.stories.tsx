import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";
import { dark } from "./play";
import {
  closest,
  expectFocusRing,
  expectFocusTarget,
  expectTarget,
  holdPress,
  hover,
  visiblePartOf,
} from "./storyChecks";
import { ZoomToolbar, type ZoomToolbarProps } from "./ZoomToolbar";
import { text } from "./storyText";

const onFitWidth = fn();
const onFitPage = fn();

function Zoomable(args: Readonly<ZoomToolbarProps>) {
  const [zoom, setZoom] = useState(args.zoom);
  return <ZoomToolbar {...args} zoom={zoom} onZoomChange={setZoom} />;
}

const meta = {
  component: ZoomToolbar,
  tags: ["untranslated"],
  args: {
    label: text("縮放", "Zoom"),
    zoom: 1.2,
    onZoomChange: () => undefined,
    fitWidthLabel: text("符合寬度", "Fit to width"),
    onFitWidth,
    fitPageLabel: text("符合頁面", "Fit to page"),
    onFitPage,
  },
  render: (args) => (
    <div className="p-2">
      <Zoomable {...args} />
    </div>
  ),
} satisfies Meta<typeof ZoomToolbar>;

export default meta;
type Story = StoryObj<typeof meta>;

const fitWidth = () =>
  screen.getByRole("button", { name: text("符合寬度", "Fit to width") });

export const Default: Story = {};
export const Dark: Story = dark;

export const Hovered: Story = { play: () => hover(fitWidth) };
export const Pressed: Story = { play: () => holdPress(fitWidth) };
export const Disabled: Story = { args: { isDisabled: true } };

export const Keyboard: Story = {
  tags: ["!dev"],
  play: async () => {
    await userEvent.tab();
    await expect(fitWidth()).toHaveFocus();
    await expectFocusTarget();
    await userEvent.keyboard("{Enter}");
    await expect(onFitWidth).toHaveBeenCalled();
    await userEvent.tab();
    await expectFocusTarget();
    await userEvent.keyboard(" ");
    await expect(onFitPage).toHaveBeenCalled();
    await userEvent.tab();
    const slider = () =>
      screen.getByRole("slider", { name: text("縮放", "Zoom") });
    await expect(slider()).toHaveFocus();
    const thumb = closest(slider, ".selah-slider-thumb");
    await expectFocusRing(visiblePartOf(thumb));
    await expectTarget(thumb);
    await userEvent.keyboard("{ArrowRight}");
    await expect(slider()).toHaveAttribute("aria-valuetext", "125%");
    await userEvent.tab();
    await expectFocusTarget();
    await userEvent.keyboard("{Enter}");
    await waitFor(async () =>
      expect(screen.getByRole("menuitemradio", { name: "125%" })).toHaveFocus(),
    );
    await userEvent.keyboard("{ArrowDown}{Enter}");
    await waitFor(async () =>
      expect(screen.getByRole("button", { name: "150%" })).toHaveFocus(),
    );
  },
};
