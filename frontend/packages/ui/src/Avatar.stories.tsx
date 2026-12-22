import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen } from "storybook/test";
import { dark } from "./play";
import { expectMeasures, type Find } from "./storyChecks";
import { Avatar } from "./Avatar";

const meta = {
  component: Avatar,
  args: { name: "陳以馨" },
} satisfies Meta<typeof Avatar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Initial: Story = {};
export const InitialDark: Story = dark;

export const Latin: Story = { args: { name: "Grace Lin" } };

// A data URL keeps the story free of requests to other origins.
const picture = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36"><rect width="36" height="36" fill="#8a9a7b"/><circle cx="18" cy="14" r="6" fill="#f4efe6"/><rect x="8" y="23" width="20" height="13" rx="10" fill="#f4efe6"/></svg>',
)}`;

export const Picture: Story = { args: { src: picture } };
export const PictureDark: Story = { ...Picture, ...dark };

const avatar =
  (name: string): Find =>
  () =>
    screen.getByText(name).closest(".selah-avatar") ?? document.body;

// Issue #159: the prototype tells members apart by color. The avatar of the signed-in member is ink, and the avatars
// of a team overlap.
export const Issue159Tones: Story = {
  render: () => (
    <div className="flex flex-col gap-4 bg-card p-4">
      <div className="flex items-center gap-2">
        <Avatar name="Author" size="xs" tone="ink" />
        <Avatar name="Signed in" tone="ink" />
        <Avatar name="Commenter" size="lg" />
      </div>
      <div className="flex">
        <Avatar isStacked name="Ink" size="sm" tone="ink" />
        <Avatar isStacked name="Ember" size="sm" tone="ember" />
        <Avatar isStacked name="Slate" size="sm" tone="slate" />
        <Avatar isStacked name="Gold" size="sm" tone="gold" />
      </div>
      <div className="flex gap-2">
        <Avatar name="Soft gold" tone="gold-soft" />
        <Avatar name="Soft ember" tone="ember-soft" />
        <Avatar name="Soft blue" tone="blue-soft" />
        <Avatar name="Soft green" tone="green-soft" />
      </div>
    </div>
  ),
  play: async () => {
    const solid = { color: "paper", borderColor: "card", width: 32 };
    await expectMeasures(avatar("Author"), {
      width: 22,
      height: 22,
      fontSize: 12,
      fontWeight: 500,
      color: "paper",
      backgroundColor: "ink",
    });
    await expectMeasures(avatar("Signed in"), { width: 36, fontSize: 13 });
    await expectMeasures(avatar("Commenter"), {
      width: 40,
      fontSize: "fs-md",
      color: "ink-soft",
    });
    await expectMeasures(avatar("Ink"), {
      ...solid,
      backgroundColor: "ink",
      borderBottomWidth: 2,
      fontSize: 12,
    });
    await expectMeasures(avatar("Ember"), {
      ...solid,
      backgroundColor: "danger",
    });
    await expectMeasures(avatar("Slate"), {
      ...solid,
      backgroundColor: "ink-mute",
    });
    await expectMeasures(avatar("Gold"), {
      ...solid,
      backgroundColor: "gold-text",
    });
    const left = (name: string) => avatar(name)().getBoundingClientRect().left;
    await expect(left("Ember") - left("Ink")).toBe(24);
    await expectMeasures(avatar("Soft gold"), {
      color: "gold-text",
      backgroundColor: "selected",
    });
    await expectMeasures(avatar("Soft ember"), {
      color: "danger",
      backgroundColor: "danger-soft",
    });
    await expectMeasures(avatar("Soft blue"), {
      color: "info",
      backgroundColor: "info-soft",
    });
    await expectMeasures(avatar("Soft green"), {
      color: "success",
      backgroundColor: "success-soft",
    });
  },
};
export const Issue159TonesDark: Story = { ...Issue159Tones, ...dark };
