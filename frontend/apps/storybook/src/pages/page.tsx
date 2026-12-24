// What the page stories share: the client's frame, its messages in the locale of the toolbar, and actions that call no
// API.
import { activate, pickLocale } from "@selah/i18n";
import type { ReactNode } from "react";
import { screen } from "storybook/test";
import type { LibraryActions } from "web/ui/MusicWorkList";
import type { Membership, Reauthentication } from "web/ui/routes";
import { Shell } from "web/ui/Shell";
import { MemberActions } from "web/ui/MemberActions";
import { SignOut } from "web/ui/SignOut";
import { noReauthentication } from "web/ui/testReauthentication";

type Globals = Readonly<{ globals: Readonly<Record<string, unknown>> }>;

export const nothing = (): void => {};

export const succeeds = () =>
  Promise.resolve({ ok: true as const, value: null });

export const fails = () =>
  Promise.resolve({
    ok: false as const,
    error: { kind: "unexpected" as const },
  });

const notFound = () =>
  Promise.resolve({
    ok: false as const,
    error: { kind: "notFound" as const },
  });

/** The people of a server without credits, for a page that does not show them. */
export const noPeople: LibraryActions["people"] = {
  find: notFound,
  get: notFound,
  create: notFound,
  update: notFound,
  creditsOf: notFound,
  credits: notFound,
  addCredit: notFound,
  removeCredit: notFound,
};

export const never = () => new Promise<never>(() => {});

type Credits = Extract<
  Awaited<ReturnType<LibraryActions["people"]["credits"]>>,
  { ok: true }
>["value"];

const samplePeople = [
  { id: "p1", name: "示範作者一" },
  { id: "p2", name: "示範作者二" },
  { id: "p3", name: "Sample Author" },
];

/** The people of a page that shows the credits. */
export const peopleWith = (
  credits: Readonly<Credits>,
): LibraryActions["people"] => ({
  ...noPeople,
  find: (text) =>
    Promise.resolve({
      ok: true,
      value: samplePeople.filter(({ name }: Readonly<{ name: string }>) =>
        name.includes(text),
      ),
    }),
  credits: () => Promise.resolve({ ok: true, value: credits }),
  addCredit: succeeds,
  removeCredit: succeeds,
});

export const peopleLoading = { ...noPeople, credits: never };
export const peopleFailing = { ...noPeople, credits: fails };

/** The membership of a page that does not use it. */
export const membership: Membership = {
  members: {
    currentMember: fails,
    members: fails,
    resetMfa: fails,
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
  ensureRecent: succeeds,
  enrol: fails,
  activate: fails,
  deactivate: fails,
  regenerateRecoveryCodes: fails,
};

/** The passkey actions of a page that does not use them. */
export const passkeys = { list: fails, register: fails, remove: fails };

/** The reauthentication of a page that never asks for it. */
export const reauthentication: Reauthentication = {
  prompt: noReauthentication.prompt,
  Step: () => <></>,
};

const withShell = (Story: () => ReactNode) => (
  <Shell onUnauthenticated={nothing} onMfaRequired={nothing} actions={null}>
    <>{Story()}</>
  </Shell>
);

/** The frame of a member's screen, whose top bar links to `linkTo`. */
export const withMemberShell =
  (linkTo: "/" | "/settings") => (Story: () => ReactNode) => (
    <Shell
      onUnauthenticated={nothing}
      onMfaRequired={nothing}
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

/** The frame of the screen that a member without MFA cannot leave. */
export const withMfaSetupShell = (Story: () => ReactNode) => (
  <Shell
    onUnauthenticated={nothing}
    onMfaRequired={nothing}
    actions={<SignOut signOut={succeeds} onSignedOut={nothing} />}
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
