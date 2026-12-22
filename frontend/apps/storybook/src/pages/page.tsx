// What the page stories share: the client's frame, its messages in the locale of the toolbar, and actions that call no
// API.
import { activate, pickLocale } from "@selah/i18n";
import type { ReactNode } from "react";
import { screen } from "storybook/test";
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
