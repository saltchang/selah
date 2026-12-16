import type { Meta, StoryObj } from "@storybook/react-vite";
import { Avatar } from "./Avatar";

const meta = {
  component: Avatar,
  args: { name: "陳以馨" },
} satisfies Meta<typeof Avatar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Initial: Story = {};
export const InitialDark: Story = { globals: { theme: "dark" } };

export const Latin: Story = { args: { name: "Grace Lin" } };

// A data URL keeps the story free of requests to other origins.
const picture = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36"><rect width="36" height="36" fill="#8a9a7b"/><circle cx="18" cy="14" r="6" fill="#f4efe6"/><rect x="8" y="23" width="20" height="13" rx="10" fill="#f4efe6"/></svg>',
)}`;

export const Picture: Story = { args: { src: picture } };
export const PictureDark: Story = { ...Picture, globals: { theme: "dark" } };
