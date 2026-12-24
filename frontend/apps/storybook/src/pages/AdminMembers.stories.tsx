import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ComponentProps, ReactNode } from "react";
import { screen, spyOn, userEvent, within } from "storybook/test";
import AdminMembers from "web/ui/AdminMembers";
import { adminOfflineMessage } from "web/ui/routes";
import { Shell } from "web/ui/Shell";
import { fails, nothing, page, succeeds } from "./page";

type Actions = ComponentProps<typeof AdminMembers>["members"];
type ItemOf<List extends "members" | "invitations"> = Extract<
  Awaited<ReturnType<Actions[List]>>,
  { readonly ok: true }
>["value"]["items"][number];
type Member = ItemOf<"members">;
type Invitation = ItemOf<"invitations">;

const members: readonly Member[] = [
  {
    id: "m1",
    displayName: "示範管理者",
    email: "admin@example.com",
    role: "administrator",
    status: "active",
  },
  {
    id: "m2",
    displayName: "示範編輯者",
    email: "an-editor-with-a-long-address@music.example.com",
    role: "editor",
    status: "active",
  },
  {
    id: "m3",
    displayName: null,
    email: "viewer@example.com",
    role: "viewer",
    status: "active",
  },
];

const invitation: Invitation = {
  id: "i1",
  email: "guest@example.com",
  role: "contributor",
  status: "pending",
  expiresAt: "2026-12-29T02:00:00Z",
  mail: "sent",
};

const invitations: readonly Invitation[] = [
  invitation,
  { ...invitation, id: "i2", email: "no-mail@example.com", mail: "notSent" },
  { ...invitation, id: "i3", email: "late@example.com", status: "expired" },
  { ...invitation, id: "i4", email: "viewer@example.com", status: "accepted" },
  { ...invitation, id: "i5", email: "wrong@example.com", status: "revoked" },
];

const pageOf =
  <T,>(items: readonly T[]) =>
  () =>
    Promise.resolve({ ok: true as const, value: { items, nextCursor: null } });

const waits = () => new Promise<never>(() => {});

const administrator = (requiresMfa: boolean) => () =>
  Promise.resolve({ ok: true as const, value: { id: "m1", requiresMfa } });

const administration = {
  currentMember: administrator(true),
  members: pageOf(members),
  resetMfa: succeeds,
  invitations: pageOf(invitations),
  invite: fails,
  revoke: succeeds,
  resend: succeeds,
  createLink: () =>
    Promise.resolve({
      ok: true as const,
      value: "https://selah.example.org/invitation#token=sample",
    }),
};

const meta = {
  ...page,
  title: "Pages/AdminMembers",
  component: AdminMembers,
  decorators: [
    (Story: () => ReactNode) => (
      <Shell
        onUnauthenticated={nothing}
        onMfaRequired={nothing}
        actions={null}
        offlineMessage={navigator.onLine ? undefined : adminOfflineMessage}
        isManagePage
      >
        <>{Story()}</>
      </Shell>
    ),
  ],
  args: { members: administration, copy: () => Promise.resolve(true) },
  play: async () => {
    await screen.findByText("admin@example.com");
    await screen.findByText("late@example.com");
  },
} satisfies Meta<typeof AdminMembers>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** The operator set `auth.require_mfa` to `false`. */
export const MfaNotRequired: Story = {
  args: { members: { ...administration, currentMember: administrator(false) } },
  play: async () => {
    await screen.findByText(/auth\.require_mfa/u);
  },
};

const openResetMfa = async () => {
  const [button] = await screen.findAllByRole("button", {
    name: /重設 MFA|Reset MFA/u,
  });
  await userEvent.click(button!);
  return within(await screen.findByRole("alertdialog"));
};

const confirmResetMfa = async () => {
  const dialog = await openResetMfa();
  await userEvent.click(
    dialog.getByRole("button", { name: /重設 MFA|Reset MFA/u }),
  );
};

export const ResetMfa: Story = {
  play: async () => {
    await openResetMfa();
  },
};

export const ResettingMfa: Story = {
  args: { members: { ...administration, resetMfa: waits } },
  play: async () => {
    await confirmResetMfa();
    await screen.findByText(/正在重設|Resetting/u);
  },
};

export const ResetMfaFailed: Story = {
  args: { members: { ...administration, resetMfa: fails } },
  play: async () => {
    await confirmResetMfa();
    await screen.findByRole("alert");
  },
};

export const MfaWasReset: Story = {
  play: async () => {
    await confirmResetMfa();
    await screen.findByText(/的 MFA 已重設|was reset/u);
  },
};

export const Offline: Story = {
  beforeEach: () => {
    spyOn(navigator, "onLine", "get").mockReturnValue(false);
  },
};

export const Loading: Story = {
  args: {
    members: { ...administration, members: waits, invitations: waits },
  },
  play: page.play,
};

export const LoadFailed: Story = {
  args: {
    members: { ...administration, members: fails, invitations: fails },
  },
  play: async () => {
    await screen.findAllByRole("alert");
  },
};

/** Regression test for #126. */
export const CurrentMemberLoading: Story = {
  args: { members: { ...administration, currentMember: waits } },
  play: async () => {
    await screen.findByText(/正在載入成員|Loading members/u);
    await screen.findByText("late@example.com");
  },
};

/** Regression test for #126. */
export const CurrentMemberFailed: Story = {
  args: { members: { ...administration, currentMember: fails } },
  play: async () => {
    await screen.findByRole("alert");
    await screen.findByText("late@example.com");
  },
};

export const Empty: Story = {
  args: {
    members: {
      ...administration,
      members: pageOf([]),
      invitations: pageOf([]),
    },
  },
  play: page.play,
};

export const Invite: Story = {
  play: async () => {
    await userEvent.click(
      await screen.findByRole("button", { name: /邀請成員|Invite a member/u }),
    );
    await screen.findByRole("dialog");
  },
};

export const CreatedLink: Story = {
  play: async () => {
    await userEvent.click(
      await screen.findByRole("button", { name: /產生連結|Create link/u }),
    );
    await screen.findByRole("dialog");
  },
};
