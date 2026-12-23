// What the page stories share: the client's frame, its messages in the locale of the toolbar, and actions that call no
// API.
import { activate, pickLocale } from "@selah/i18n";
import type { ReactNode } from "react";
import { screen } from "storybook/test";
import type { Membership } from "web/ui/routes";
import { Shell } from "web/ui/Shell";
import { MemberActions } from "web/ui/MemberActions";

type Globals = Readonly<{ globals: Readonly<Record<string, unknown>> }>;

export const nothing = (): void => {};

export const succeeds = () =>
  Promise.resolve({ ok: true as const, value: null });

export const fails = () =>
  Promise.resolve({
    ok: false as const,
    error: { kind: "unexpected" as const },
  });

/** The membership of a page that does not use it. */
export const membership: Membership = {
  members: {
    members: fails,
    invitations: fails,
    invite: fails,
    revoke: fails,
    resend: fails,
    createLink: fails,
    heldInvitation: fails,
    accept: fails,
  },
  copy: () => Promise.resolve(false),
  invitationToken: null,
};

/** The TOTP actions of a page that does not use them. */
export const totp = {
  status: fails,
  enrol: fails,
  activate: fails,
  deactivate: fails,
  regenerateRecoveryCodes: fails,
};

/** The passkey actions of a page that does not use them. */
export const passkeys = { list: fails, register: fails, remove: fails };

const withShell = (Story: () => ReactNode) => (
  <Shell onUnauthenticated={nothing} actions={null}>
    <>{Story()}</>
  </Shell>
);

/** The frame of a member's screen, whose top bar links to `linkTo`. */
export const withMemberShell =
  (linkTo: "/" | "/settings") => (Story: () => ReactNode) => (
    <Shell
      onUnauthenticated={nothing}
      actions={
        <MemberActions
          linkTo={linkTo}
          signOut={succeeds}
          onSignedOut={nothing}
        />
      }
    >
      <>{Story()}</>
    </Shell>
  );

/** The settings of a page story. The play function ends once the page has loaded its fake data. */
export const page = {
  decorators: [withShell],
  parameters: { layout: "fullscreen" },
  loaders: [
    ({ globals }: Globals) => activate(pickLocale([String(globals["locale"])])),
  ],
  play: async () => {
    await screen.findByRole("heading", { level: 1 });
  },
};
