import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ComponentProps } from "react";
import { screen, userEvent } from "storybook/test";
import SetUpMfa from "web/ui/SetUpMfa";
import { fails, nothing, page, succeeds, withMfaSetupShell } from "./page";

type Args = ComponentProps<typeof SetUpMfa>;
type TotpArgs = Args["totp"];
type PasskeyArgs = Args["passkeys"];

const secret = "JBSWY3DPEHPK3PXP".repeat(2);
const recoveryCodes = Array.from(
  { length: 10 },
  (_, index) => `ab${index}c-d3ef-gh4j-km5n`,
);
const newCodes = () =>
  Promise.resolve({ ok: true as const, value: recoveryCodes });

const totp: TotpArgs = {
  status: () =>
    Promise.resolve({
      ok: true,
      value: { enabled: false, recoveryCodesLeft: 0 },
    }),
  enrol: () =>
    Promise.resolve({
      ok: true,
      value: {
        secret,
        uri: `otpauth://totp/selah:editor%40example.org?secret=${secret}&issuer=selah`,
      },
    }),
  ensureRecent: succeeds,
  activate: newCodes,
  deactivate: succeeds,
  regenerateRecoveryCodes: newCodes,
};
const passkeys: PasskeyArgs = {
  list: () => Promise.resolve({ ok: true, value: [] }),
  register: succeeds,
  remove: succeeds,
};
const waits = () => new Promise<never>(() => {});
const notOffered: PasskeyArgs["list"] = () =>
  Promise.resolve({ ok: false, error: { kind: "notFound" } });

const press = async (name: Readonly<RegExp>) =>
  userEvent.click(await screen.findByRole("button", { name }));

const meta = {
  ...page,
  title: "Pages/SetUpMfa",
  component: SetUpMfa,
  decorators: [withMfaSetupShell],
  args: { totp, passkeys, onDone: nothing },
  play: async () => {
    await screen.findByRole("button", { name: /設定 TOTP|Set up TOTP/u });
    await screen.findByText(/還沒有 passkey|You have no passkeys/u);
  },
} satisfies Meta<typeof SetUpMfa>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The member has no MFA, so both sections show their empty state. */
export const Default: Story = {};

export const Loading: Story = {
  args: {
    totp: { ...totp, status: waits },
    passkeys: { ...passkeys, list: waits },
  },
  play: async () => {
    await screen.findAllByText(/正在載入|Loading/u);
  },
};

export const LoadFailed: Story = {
  args: {
    totp: { ...totp, status: fails },
    passkeys: { ...passkeys, list: fails },
  },
  play: async () => {
    await screen.findAllByRole("alert");
  },
};

/** The server has no domain that a passkey can belong to. */
export const PasskeysNotOffered: Story = {
  args: { passkeys: { ...passkeys, list: notOffered } },
  play: async () => {
    await screen.findByText(/沒有提供 passkey|has no passkeys/u);
  },
};

/** The Tauri App, which cannot create a passkey. */
export const InTheApp: Story = {
  args: { passkeys: { ...passkeys, register: null } },
  play: async () => {
    await screen.findByText(/在瀏覽器開啟|in your browser/u);
  },
};

export const SetUpTotp: Story = {
  play: async () => {
    await press(/設定 TOTP|Set up TOTP/u);
    await screen.findByRole("img", { name: /QR code/u });
  },
};

export const RecoveryCodes: Story = {
  play: async () => {
    await press(/設定 TOTP|Set up TOTP/u);
    await userEvent.type(await screen.findByRole("textbox"), "123456");
    await press(/啟用 TOTP|Enable TOTP/u);
    await screen.findByText("ab0c-d3ef-gh4j-km5n");
  },
};
