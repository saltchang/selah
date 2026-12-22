import type { Meta, StoryObj } from "@storybook/react-vite";
import NotFound from "web/ui/NotFound";
import { page } from "./page";

const meta = {
  ...page,
  title: "Pages/NotFound",
  component: NotFound,
} satisfies Meta<typeof NotFound>;

export default meta;

export const Default: StoryObj<typeof meta> = {};
