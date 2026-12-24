import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ComponentProps } from "react";
import { viewport } from "@selah/ui/play";
import { expect, screen, userEvent, within } from "storybook/test";
import Settings from "web/ui/Settings";
import { fails, page, succeeds, withMemberShell } from "./page";

const secret = "JBSWY3DPEHPK3PXP".repeat(2);
const recoveryCodes = Array.from(
  { length: 10 },
  (_, index) => `ab${index}c-d3ef-gh4j-km5n`,
);
const status = (enabled: boolean, recoveryCodesLeft: number) => () =>
  Promise.resolve({ ok: true as const, value: { enabled, recoveryCodesLeft } });
const newCodes = () =>
  Promise.resolve({ ok: true as const, value: recoveryCodes });

const totp = {
  status: status(true, 8),
  enrol: () =>
    Promise.resolve({
      ok: true as const,
      value: {
        secret,
        uri: `otpauth://totp/selah:member%40example.org?secret=${secret}&issuer=selah`,
      },
    }),
  ensureRecent: succeeds,
  activate: newCodes,
  deactivate: succeeds,
  regenerateRecoveryCodes: newCodes,
};
const off = {
  totp: { ...totp, status: status(false, 0) },
};

type Passkeys = ComponentProps<typeof Settings>["passkeys"];
type PasskeyList = Awaited<ReturnType<Passkeys["list"]>>;

const macBook = {
  id: "01980000-0000-7000-8000-000000000001",
  name: "MacBook",
  createdAt: "2026-11-02T09:30:00Z",
  lastUsedAt: "2026-12-20T01:15:00Z",
};
const pixel = {
  id: "01980000-0000-7000-8000-000000000002",
  name: "Pixel",
  createdAt: "2026-12-18T12:00:00Z",
  lastUsedAt: null,
};
const lists =
  (value: Extract<PasskeyList, { ok: true }>["value"]) =>
  (): Promise<PasskeyList> =>
    Promise.resolve({ ok: true, value });

const passkeys: Passkeys = {
  list: lists([macBook, pixel]),
  register: succeeds,
  remove: succeeds,
};
const failsWith =
  (kind: Extract<PasskeyList, { ok: false }>["error"]["kind"]) => () =>
    Promise.resolve({ ok: false as const, error: { kind } });
const waits = () => new Promise<never>(() => {});

const press = async (name: Readonly<RegExp>) =>
  userEvent.click(await screen.findByRole("button", { name }));

const pressIn = async (
  role: "dialog" | "alertdialog",
  name: Readonly<RegExp>,
) =>
  userEvent.click(
    within(await screen.findByRole(role)).getByRole("button", { name }),
  );

const meta = {
  ...page,
  title: "Pages/Settings",
  component: Settings,
  decorators: [withMemberShell("/")],
  args: { totp, passkeys },
  play: async () => {
    await screen.findByText(/8/u);
  },
} satisfies Meta<typeof Settings>;

export default meta;
type Story = StoryObj<typeof meta>;

/** TOTP is on. */
export const Default: Story = {};

export const Off: Story = {
  args: off,
  play: async () => {
    await screen.findByRole("button", { name: /設定 TOTP|Set up TOTP/u });
  },
};

export const SetUp: Story = {
  args: off,
  play: async () => {
    await press(/設定 TOTP|Set up TOTP/u);
    await screen.findByRole("img", { name: /QR code/u });
  },
};

export const RecoveryCodes: Story = {
  args: off,
  play: async () => {
    await press(/設定 TOTP|Set up TOTP/u);
    await userEvent.type(await screen.findByRole("textbox"), "123456");
    await press(/啟用 TOTP|Enable TOTP/u);
    await screen.findByText("ab0c-d3ef-gh4j-km5n");
  },
};

export const Disable: Story = {
  play: async () => {
    await press(/停用 TOTP|Disable TOTP/u);
    await screen.findByRole("dialog");
  },
};

export const Loading: Story = {
  args: { totp: { ...totp, status: () => new Promise<never>(() => {}) } },
  play: async () => {
    await screen.findByText(/正在載入|Loading/u);
  },
};

export const LoadFailed: Story = {
  args: { totp: { ...totp, status: fails } },
  play: async () => {
    await screen.findByRole("alert");
  },
};

export const NoPasskeys: Story = {
  args: {
    passkeys: { ...passkeys, list: lists([]) },
  },
  play: async () => {
    await screen.findByText(/還沒有 passkey|You have no passkeys/u);
  },
};

export const PasskeysLoading: Story = {
  args: { passkeys: { ...passkeys, list: waits } },
  play: async () => {
    await screen.findByText(/正在載入|Loading/u);
  },
};

export const PasskeysLoadFailed: Story = {
  args: { passkeys: { ...passkeys, list: fails } },
  play: async () => {
    await screen.findByRole("alert");
  },
};

/** The server has no domain that a passkey can belong to. */
export const PasskeysNotOffered: Story = {
  args: { passkeys: { ...passkeys, list: failsWith("notFound") } },
  play: async () => {
    await screen.findByText(/沒有提供 passkey|has no passkeys/u);
  },
};

/** The Tauri App, which cannot create a passkey. */
export const PasskeysInTheApp: Story = {
  args: { passkeys: { ...passkeys, register: null } },
  play: async () => {
    await screen.findByText(/在瀏覽器開啟|in your browser/u);
  },
};

export const AddPasskey: Story = {
  play: async () => {
    await press(/新增 passkey|Add a passkey/u);
    await screen.findByRole("dialog");
  },
};

export const AddPasskeyFailed: Story = {
  args: { passkeys: { ...passkeys, register: failsWith("alreadyExists") } },
  play: async () => {
    await press(/新增 passkey|Add a passkey/u);
    await userEvent.type(await screen.findByRole("textbox"), "MacBook");
    await pressIn("dialog", /新增 passkey|Add a passkey/u);
    await screen.findByRole("alert");
  },
};

const removeFirst = async () => {
  const [first] = await screen.findAllByRole("button", {
    name: /^(?:移除|Remove)$/u,
  });
  if (first) await userEvent.click(first);
  await screen.findByRole("alertdialog");
};

export const RemovePasskey: Story = { play: removeFirst };

// Regression for issue #124: in a page of 640 px, the label broke into two lines and touched the border of the button.
export const NarrowPasskeys: Story = {
  tags: ["!dev"],
  ...viewport(640),
  args: {
    passkeys: {
      ...passkeys,
      list: lists([
        {
          ...macBook,
          name: "辦公室的共用平板電腦",
          createdAt: "2026-12-22T22:37:00Z",
          lastUsedAt: "2026-12-23T22:37:00Z",
        },
      ]),
    },
  },
  play: async () => {
    const button = await screen.findByRole("button", {
      name: /^(?:移除|Remove)$/u,
    });
    const label = document.createRange();
    label.selectNodeContents(button);
    await expect(label.getClientRects()).toHaveLength(1);
  },
};

/** The member has no other way to sign in. */
export const LastPasskey: Story = {
  args: {
    passkeys: {
      ...passkeys,
      list: lists([macBook]),
      remove: failsWith("alreadyExists"),
    },
  },
  play: async () => {
    await removeFirst();
    await pressIn("alertdialog", /^(?:移除|Remove)$/u);
    await screen.findByRole("alert");
  },
};

/** An administrator or editor has no other MFA. */
export const LastMfaPasskey: Story = {
  args: {
    passkeys: {
      ...passkeys,
      list: lists([macBook]),
      remove: failsWith("lastMfa"),
    },
  },
  play: LastPasskey.play,
};

/** An administrator or editor has no other MFA. */
export const LastMfaTotp: Story = {
  args: { totp: { ...totp, deactivate: failsWith("lastMfa") } },
  play: async () => {
    await press(/停用 TOTP|Disable TOTP/u);
    await userEvent.type(await screen.findByRole("textbox"), "123456");
    await pressIn("dialog", /停用 TOTP|Disable TOTP/u);
    await screen.findByRole("alert");
  },
};
