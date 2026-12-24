import type { Meta, StoryObj } from "@storybook/react-vite";
import { AppSignIn } from "web/ui/AppSignIn";
import { nothing, page } from "./page";

const meta = {
  ...page,
  title: "Pages/AppSignIn",
  component: AppSignIn,
  args: {
    list: () =>
      Promise.resolve({ ok: true, value: { items: [], nextCursor: null } }),
    authorizeApp: () => Promise.resolve({ ok: true, value: "#app" }),
    request: { codeChallenge: "sample", state: "sample" },
    onUnauthenticated: nothing,
  },
} satisfies Meta<typeof AppSignIn>;

export default meta;

export const Default: StoryObj<typeof meta> = {};

/** The App opened the page to verify its member again. */
export const Reauthentication: StoryObj<typeof meta> = {
  args: {
    request: { codeChallenge: "sample", state: "sample", reauthenticate: true },
  },
};
