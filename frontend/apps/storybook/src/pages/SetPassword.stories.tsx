import type { Meta, StoryObj } from "@storybook/react-vite";
import { SetPassword } from "web/ui/SetPassword";
import { nothing, page, succeeds } from "./page";

const meta = {
  ...page,
  title: "Pages/SetPassword",
  component: SetPassword,
  args: { setPassword: succeeds, token: "sample", onPasswordSet: nothing },
} satisfies Meta<typeof SetPassword>;

export default meta;

export const Default: StoryObj<typeof meta> = {};
