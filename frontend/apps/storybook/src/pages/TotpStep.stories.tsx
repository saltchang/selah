import type { Meta, StoryObj } from "@storybook/react-vite";
import { screen, userEvent } from "storybook/test";
import TotpStep, { type FinishSignInAction } from "web/ui/TotpStep";
import { nothing, page } from "./page";

const send = async (code: string) => {
  await userEvent.type(await screen.findByRole("textbox"), code);
  await userEvent.click(
    screen.getByRole("button", { name: /完成登入|Finish signing in/u }),
  );
};

const meta = {
  ...page,
  title: "Pages/TotpStep",
  component: TotpStep,
  args: {
    finishSignIn: (): ReturnType<FinishSignInAction> =>
      Promise.resolve({ ok: true, value: 7 }),
    onSignedIn: nothing,
    onExpired: nothing,
    onBack: nothing,
  },
} satisfies Meta<typeof TotpStep>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The step after the password, the sign-in link or Google. */
export const Default: Story = {};

export const WrongCode: Story = {
  args: {
    finishSignIn: (): ReturnType<FinishSignInAction> =>
      Promise.resolve({ ok: false, error: { kind: "invalid" } }),
  },
  play: async () => {
    await send("123456");
    await screen.findByRole("alert");
  },
};

const enterRecoveryCode = async () =>
  userEvent.click(
    await screen.findByRole("button", {
      name: /使用復原碼|Use a recovery code/u,
    }),
  );

export const RecoveryCode: Story = {
  play: async () => {
    await enterRecoveryCode();
    await screen.findByRole("textbox", { name: /復原碼|Recovery code/u });
  },
};

export const RecoveryCodeUsed: Story = {
  play: async () => {
    await enterRecoveryCode();
    await send("ab0c-d3ef-gh4j-km5n");
    await screen.findByRole("status");
  },
};

// The last story, because React shows no result of a later action on the page while this one is pending.
export const Checking: Story = {
  args: { finishSignIn: () => new Promise<never>(() => {}) },
  play: async () => {
    await send("123456");
    await screen.findByText(/正在確認|Checking/u);
  },
};
