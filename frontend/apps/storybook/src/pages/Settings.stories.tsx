import type { Meta, StoryObj } from "@storybook/react-vite";
import { screen, userEvent } from "storybook/test";
import Settings from "web/ui/Settings";
import { fails, page, succeeds, withMemberShell } from "./page";

const secret = "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP";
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
  activate: newCodes,
  deactivate: succeeds,
  regenerateRecoveryCodes: newCodes,
};
const off = {
  totp: { ...totp, status: status(false, 0) },
};

const press = async (chinese: string, english: string) =>
  userEvent.click(
    await screen.findByRole("button", {
      name: new RegExp(`${chinese}|${english}`, "u"),
    }),
  );

const meta = {
  ...page,
  title: "Pages/Settings",
  component: Settings,
  decorators: [withMemberShell("/")],
  args: { totp },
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
    await press("設定 TOTP", "Set up TOTP");
    await screen.findByRole("img", { name: /QR code/u });
  },
};

export const RecoveryCodes: Story = {
  args: off,
  play: async () => {
    await press("設定 TOTP", "Set up TOTP");
    await userEvent.type(await screen.findByRole("textbox"), "123456");
    await press("啟用 TOTP", "Enable TOTP");
    await screen.findByText("ab0c-d3ef-gh4j-km5n");
  },
};

export const Disable: Story = {
  play: async () => {
    await press("停用 TOTP", "Disable TOTP");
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
