import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ComponentProps, ReactNode } from "react";
import { screen, spyOn, userEvent } from "storybook/test";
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

const mfa = (isRequired: boolean) => () =>
  Promise.resolve({ ok: true as const, value: isRequired });

const administration = {
  requiresMfa: mfa(true),
  members: pageOf(members),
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
  args: { members: { ...administration, requiresMfa: mfa(false) } },
  play: async () => {
    await screen.findByText(/auth\.require_mfa/u);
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
