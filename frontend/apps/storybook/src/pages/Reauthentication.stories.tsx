import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ComponentProps } from "react";
import { screen, userEvent } from "storybook/test";
import {
  ReauthenticationDialog,
  ReauthenticationStep,
} from "web/ui/Reauthentication";
import Settings from "web/ui/Settings";
import {
  fails,
  nothing,
  page,
  passkeys,
  succeeds,
  totp,
  withMemberShell,
} from "./page";

type Gateway = ComponentProps<typeof ReauthenticationStep>["gateway"];

const offers = (passkey: boolean, password: boolean, code: boolean) => () =>
  Promise.resolve({ ok: true as const, value: { passkey, password, code } });
const waits = () => new Promise<never>(() => {});
const refuses = () =>
  Promise.resolve({ ok: false as const, error: { kind: "invalid" as const } });

const gateway: Gateway = {
  methods: offers(true, true, true),
  withPassword: succeeds,
  withPasskey: succeeds,
  ensureRecent: succeeds,
};

const verify = async (name: Readonly<RegExp>) =>
  userEvent.click(await screen.findByRole("button", { name }));

const typePassword = async () => {
  await userEvent.type(
    await screen.findByLabelText(/^(密碼|Password)/u),
    "a sample password",
  );
  await verify(/^(驗證|Verify)$/u);
};

const canCancel = () =>
  screen.findByRole("button", { name: /^(取消|Cancel)$/u });

const meta = {
  ...page,
  title: "Pages/Reauthentication",
  component: ReauthenticationStep,
  decorators: [withMemberShell("/")],
  args: {
    gateway,
    signOut: succeeds,
    onVerified: nothing,
    onSignedOut: nothing,
  },
  render: (args) => (
    <>
      <Settings
        totp={{ ...totp, status: waits }}
        passkeys={{ ...passkeys, list: waits }}
      />
      <ReauthenticationDialog onCancel={nothing}>
        <ReauthenticationStep {...args} />
      </ReauthenticationDialog>
    </>
  ),
  play: async () => {
    await screen.findByRole("button", {
      name: /以 passkey 驗證|Verify with a passkey/u,
    });
  },
} satisfies Meta<typeof ReauthenticationStep>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The member has a passkey, a password and TOTP. */
export const Default: Story = {};

export const OnlyPasskey: Story = {
  args: { gateway: { ...gateway, methods: offers(true, false, false) } },
};

export const PasswordAndCode: Story = {
  args: { gateway: { ...gateway, methods: offers(false, true, true) } },
  play: async () => {
    await screen.findByLabelText(/TOTP 碼|TOTP code/u);
  },
};

export const OnlyPassword: Story = {
  args: { gateway: { ...gateway, methods: offers(false, true, false) } },
  play: async () => {
    await screen.findByLabelText(/^(密碼|Password)/u);
  },
};

export const WrongPassword: Story = {
  args: {
    gateway: {
      ...gateway,
      methods: offers(false, true, false),
      withPassword: refuses,
    },
  },
  play: async () => {
    await typePassword();
    await screen.findByRole("alert");
  },
};

export const Verifying: Story = {
  args: {
    gateway: {
      ...gateway,
      methods: offers(false, true, false),
      withPassword: waits,
    },
  },
  play: async () => {
    await typePassword();
    await screen.findByText(/正在驗證|Verifying/u);
  },
};

export const Loading: Story = {
  args: { gateway: { ...gateway, methods: waits } },
  play: async () => {
    await screen.findByText(/驗證方式|how you can verify/u);
    await canCancel();
  },
};

export const LoadFailed: Story = {
  args: { gateway: { ...gateway, methods: fails } },
  play: async () => {
    await screen.findByRole("alert");
    await canCancel();
  },
};

/** The member signs in only with Google or a sign-in link. */
export const NoMethods: Story = {
  args: { gateway: { ...gateway, methods: offers(false, false, false) } },
  play: async () => {
    await screen.findByText(/沒有可用來驗證|no password or passkey/u);
    await canCancel();
  },
};
