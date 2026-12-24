import type { AppSignInRequest } from "@selah/core/application/identity";
import { reauthenticationPrompt } from "@selah/core/application/reauthentication";
import type { AppErrorKind } from "@selah/core/application/result";
import type { TotpGateway } from "@selah/core/application/totp";
import { activate } from "@selah/i18n";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, expect, test } from "vitest";
import { webApp, type WebClient } from "./App";
import type { IdentityActions } from "./routes";
import { noLinks } from "./testLinks";
import { refusedPasskeys } from "./testPasskeys";
import { noReauthentication } from "./testReauthentication";
import { refusedMembership } from "./testMembership";
import { noPeople } from "./testPeople";
import { noRecentVersions } from "./testRecentVersions";

const ok = <T,>(value: T) => Promise.resolve({ ok: true as const, value });
const failing = (kind: AppErrorKind) => () =>
  Promise.resolve({ ok: false as const, error: { kind } });
const unexpected = failing("unexpected");

const codes = ["ab0c-d3ef-gh4j-km5n", "ab1c-d3ef-gh4j-km5n"];
const enabled = { enabled: true, recoveryCodesLeft: 8 };
const disabled = { enabled: false, recoveryCodesLeft: 0 };
const gateway: TotpGateway = {
  status: () => ok(enabled),
  ensureRecent: () => ok(null),
  enrol: () => ok({ secret: "JBSWY3DPEHPK3PXP", uri: "otpauth://totp/x" }),
  activate: () => ok(codes),
  deactivate: () => ok(null),
  regenerateRecoveryCodes: () => ok(codes),
};

interface Arrival {
  readonly path: string;
  readonly guest?: boolean;
  readonly identity?: Partial<IdentityActions>;
  readonly totp?: Partial<TotpGateway>;
  readonly reauthentication?: WebClient["reauthentication"];
}

const show = async ({
  path,
  guest = false,
  identity = {},
  totp = {},
  reauthentication = noReauthentication,
}: Arrival) => {
  window.history.replaceState(null, "", path);
  render(
    await webApp({
      library: {
        list: () => ok({ items: [], nextCursor: null }),
        search: unexpected,
        suggest: unexpected,
        searchFilters: unexpected,
        get: unexpected,
        create: unexpected,
        update: unexpected,
        remove: unexpected,
        version: {
          get: unexpected,
          create: unexpected,
          update: unexpected,
          remove: unexpected,
        },
        people: noPeople,
        role: unexpected,
        scoreFiles: {
          versions: unexpected,
          upload: unexpected,
          read: unexpected,
          download: unexpected,
        },
        recentVersions: noRecentVersions,
        links: noLinks,
        offline: {
          save: unexpected,
          works: () => ok([]),
          versions: unexpected,
        },
      },
      totp: { ...gateway, ...totp },
      passkeys: { ...refusedPasskeys, list: () => ok([]) },
      reauthentication,
      membership: refusedMembership,
      identity: {
        setPassword: unexpected,
        signIn: () => ok("needsCode" as const),
        finishSignIn: () => ok(8),
        signOut: () => ok(null),
        listSignInProviders: () => ok([]),
        signInMethods: () => ok({ signInLink: false, passkey: false }),
        requestSignInLink: unexpected,
        signInWithLink: unexpected,
        signInWithPasskey: unexpected,
        ...identity,
      },
      setupToken: null,
      signInLinkToken: "t1",
      authorizeApp: unexpected,
      offer: guest
        ? { signInLink: false, passkey: false, providers: [] }
        : null,
    }),
  );
};

const title = (name: string) =>
  screen.findByRole("heading", { level: 1, name });
const press = async (name: string) =>
  fireEvent.click(await screen.findByRole("button", { name }));
const enter = async (label: Readonly<RegExp>, code: string) =>
  fireEvent.change(await screen.findByLabelText(label), {
    target: { value: code },
  });
const location = () => `${window.location.pathname}${window.location.hash}`;

// The first import of a lazy page can take longer than the 1 second that findBy waits.
beforeAll(() => Promise.all([import("./Home"), import("./TotpStep")]));
beforeEach(() => activate("en"));
afterEach(cleanup);

const signInWithPassword = async () => {
  await title("Sign in");
  await enter(/^Email/u, "a@selah.test");
  await enter(/^Password/u, "correct horse battery");
  await press("Sign in");
};

test("asks for a TOTP code after the password, then shows the page of the URL", async () => {
  const sent: string[] = [];
  await show({
    path: "/",
    guest: true,
    identity: {
      finishSignIn: (code) => {
        sent.push(code);
        return ok(8);
      },
    },
  });
  await signInWithPassword();

  const heading = await title("Enter your code");
  await waitFor(() => expect(document.activeElement).toBe(heading));
  await enter(/^TOTP code/u, "123 456");
  await press("Finish signing in");

  await title("Home");
  expect(sent).toEqual(["123456"]);
  expect(location()).toBe("/");
});

test.each<[string, AppSignInRequest | null, string, string]>([
  ["the home page", null, "Home", "/"],
  [
    "the App authorization",
    { codeChallenge: "c1", state: "s1" },
    "Sign in to the selah App",
    "/app-sign-in#code_challenge=c1&state=s1",
  ],
])(
  "asks for a TOTP code after a sign-in link, then shows %s",
  async (_name, app, next, url) => {
    await show({
      path: "/sign-in-link",
      identity: {
        signInWithLink: () => ok({ next: "needsCode" as const, app }),
      },
    });
    await title("Sign in with the link");
    await press("Sign in");

    await title("Enter your code");
    await enter(/^TOTP code/u, "123456");
    await press("Finish signing in");

    await title(next);
    expect(location()).toBe(url);
  },
);

test("asks for a TOTP code after a sign-in with Google that the App started", async () => {
  await show({
    path: "/app-sign-in#code_challenge=c1&state=s1&totp",
    guest: true,
  });

  await title("Enter your code");
  await enter(/^TOTP code/u, "123456");
  await press("Finish signing in");

  await title("Sign in to the selah App");
  expect(location()).toBe("/app-sign-in#code_challenge=c1&state=s1");
});

test("keeps the App sign-in request when a password needs a TOTP code", async () => {
  await show({ path: "/app-sign-in#code_challenge=c1&state=s1", guest: true });
  await signInWithPassword();
  await title("Enter your code");
  await enter(/^TOTP code/u, "123456");
  await press("Finish signing in");

  await title("Sign in to the selah App");
  expect(location()).toBe("/app-sign-in#code_challenge=c1&state=s1");
});

test.each<[AppErrorKind, string]>([
  [
    "invalid",
    "This code is wrong or was already used. Enter the code that the App shows now.",
  ],
  ["rateLimited", "Too many tries. Try again in 15 minutes."],
  [
    "unavailable",
    "selah cannot be reached. Check the connection and try again.",
  ],
])("stays on the TOTP step after a %s error", async (kind, why) => {
  await show({
    path: "/#totp",
    guest: true,
    identity: { finishSignIn: failing(kind) },
  });
  await enter(/^TOTP code/u, "123456");
  await press("Finish signing in");

  expect((await screen.findByRole("alert")).textContent).toBe(why);
  expect(screen.getByLabelText(/^TOTP code/u)).toBeDefined();
});

test("starts the sign-in again when the server no longer waits for the code", async () => {
  await show({
    path: "/#totp",
    guest: true,
    identity: { finishSignIn: failing("unauthenticated") },
  });
  await enter(/^TOTP code/u, "123456");
  await press("Finish signing in");

  await title("Sign in");
  expect((await screen.findByRole("alert")).textContent).toBe(
    "You did not enter the code within 10 minutes. Sign in again.",
  );
  expect(location()).toBe("/");
});

test("goes back to the sign-in page from the TOTP step, and keeps the App sign-in request", async () => {
  await show({
    path: "/app-sign-in#code_challenge=c1&state=s1&totp",
    guest: true,
  });
  await press("Back to sign in");

  await title("Sign in");
  expect(screen.queryByRole("alert")).toBeNull();
  expect(location()).toBe("/app-sign-in#code_challenge=c1&state=s1");
});

test("signs in with a recovery code and shows how many are left", async () => {
  await show({ path: "/#totp", guest: true });
  await press("Use a recovery code");
  await enter(/^Recovery code/u, codes[0] ?? "");
  await press("Finish signing in");

  const heading = await title("You are signed in");
  await waitFor(() => expect(document.activeElement).toBe(heading));
  expect(screen.getByRole("status").textContent).toBe("Recovery codes left: 8");
  await press("Continue to selah");

  await title("Home");
});

test("shows how many recovery codes are left after one in the TOTP code field (#123)", async () => {
  await show({ path: "/#totp", guest: true });
  await enter(/^TOTP code/u, codes[0] ?? "");
  await press("Finish signing in");

  await title("You are signed in");
  expect(screen.getByRole("status").textContent).toBe("Recovery codes left: 8");
});

test("does not say that a recovery code was used after a TOTP code in its field (#123)", async () => {
  await show({ path: "/#totp", guest: true });
  await press("Use a recovery code");
  await enter(/^Recovery code/u, "123-456");
  await press("Finish signing in");

  await title("Home");
});

test("says that a recovery code is wrong, and goes back to the TOTP code", async () => {
  await show({
    path: "/#totp",
    guest: true,
    identity: { finishSignIn: failing("invalid") },
  });
  await press("Use a recovery code");
  await enter(/^Recovery code/u, "wrong");
  await press("Finish signing in");

  expect((await screen.findByRole("alert")).textContent).toBe(
    "This recovery code is wrong or was already used.",
  );
  await press("Use a TOTP code");
  expect(await screen.findByLabelText(/^TOTP code/u)).toBeDefined();
});

test("goes from the home page to the personal settings and back", async () => {
  await show({ path: "/" });
  fireEvent.click(
    await screen.findByRole("link", { name: "Personal settings" }),
  );
  await title("Personal settings");
  expect(location()).toBe("/settings");

  fireEvent.click(screen.getByRole("link", { name: "Go to the home page" }));
  await title("Home");
});

test("enables TOTP with a code of the new secret, and shows the recovery codes once", async () => {
  const sent: string[] = [];
  await show({
    path: "/settings",
    totp: {
      status: () => ok(disabled),
      activate: (code) => {
        sent.push(code);
        return ok(codes);
      },
    },
  });
  await press("Set up TOTP");
  await screen.findByRole("img", { name: /QR code/u });
  expect(screen.getByText("JBSW Y3DP EHPK 3PXP")).toBeDefined();
  await enter(/^TOTP code/u, "123456");
  await press("Enable TOTP");

  expect(await screen.findByText(codes[0] ?? "")).toBeDefined();
  expect(sent).toEqual(["123456"]);
  await press("I saved the codes");

  expect(await screen.findByText("TOTP is on")).toBeDefined();
  expect(screen.getByText("Recovery codes left: 2")).toBeDefined();
  expect(screen.queryByText(codes[0] ?? "")).toBeNull();
});

test("leaves TOTP off after a wrong code", async () => {
  await show({
    path: "/settings",
    totp: { status: () => ok(disabled), activate: failing("invalid") },
  });
  await press("Set up TOTP");
  await enter(/^TOTP code/u, "000000");
  await press("Enable TOTP");
  await screen.findByRole("alert");
  await press("Cancel");

  expect(await screen.findByText("TOTP is off.")).toBeDefined();
});

test("says why it cannot make a secret", async () => {
  await show({
    path: "/settings",
    totp: { status: () => ok(disabled), enrol: failing("unavailable") },
  });
  await press("Set up TOTP");

  expect((await screen.findByRole("alert")).textContent).toContain(
    "selah cannot be reached.",
  );
});

test("shows the new status when another tab enabled TOTP during the setup", async () => {
  const answers = [disabled, enabled];
  await show({
    path: "/settings",
    totp: {
      status: () => ok(answers.shift() ?? enabled),
      activate: failing("notFound"),
    },
  });
  await press("Set up TOTP");
  await enter(/^TOTP code/u, "123456");
  await press("Enable TOTP");

  expect(await screen.findByText("TOTP is on")).toBeDefined();
});

test("shows the sign-in page when the session ended before a code", async () => {
  const answers = [() => ok(enabled), failing("unauthenticated")];
  await show({
    path: "/settings",
    totp: {
      status: () => (answers.shift() ?? unexpected)(),
      deactivate: failing("unauthenticated"),
    },
  });
  await press("Disable TOTP");
  const dialog = within(await screen.findByRole("dialog"));
  fireEvent.change(dialog.getByLabelText(/^TOTP code/u), {
    target: { value: "123456" },
  });
  fireEvent.click(dialog.getByRole("button", { name: "Disable TOTP" }));

  await title("Sign in");
});

test("disables TOTP after a code", async () => {
  await show({ path: "/settings" });
  await press("Disable TOTP");
  const dialog = within(await screen.findByRole("dialog"));
  fireEvent.change(dialog.getByLabelText(/^TOTP code/u), {
    target: { value: "123456" },
  });
  fireEvent.click(dialog.getByRole("button", { name: "Disable TOTP" }));

  expect(await screen.findByText("TOTP is off.")).toBeDefined();
});

test("shows new recovery codes after a code", async () => {
  await show({ path: "/settings" });
  await press("Make new recovery codes");
  const dialog = within(await screen.findByRole("dialog"));
  fireEvent.change(dialog.getByLabelText(/^TOTP code/u), {
    target: { value: "123456" },
  });
  fireEvent.click(
    dialog.getByRole("button", { name: "Make new recovery codes" }),
  );

  expect(await screen.findByText(codes[1] ?? "")).toBeDefined();
});

test("shows the loading state, then the error with a retry", async () => {
  const answers = [failing("unavailable"), () => ok(enabled)];
  await show({
    path: "/settings",
    totp: { status: () => (answers.shift() ?? unexpected)() },
  });

  await screen.findByRole("alert");
  await press("Try again");
  expect(await screen.findByText("TOTP is on")).toBeDefined();
});

test("shows that the settings are loading", async () => {
  await show({
    path: "/settings",
    totp: { status: () => new Promise<never>(() => {}) },
  });

  expect(await screen.findByText("Loading your TOTP settings…")).toBeDefined();
});

type Verification = WebClient["reauthentication"]["gateway"];

/** Settings of a member who verified their identity too long ago. */
const showStale = async (
  verification: Partial<Verification>,
  {
    pressed = "Disable TOTP",
    status = enabled,
    identity = {},
  }: Readonly<{
    pressed?: string;
    status?: Readonly<typeof enabled>;
    identity?: Arrival["identity"];
  }> = {},
) => {
  const prompt = reauthenticationPrompt();
  await show({
    path: "/settings",
    identity,
    totp: {
      status: () => ok(status),
      ensureRecent: async () =>
        (await prompt.ask()) ? ok(null) : failing("reauthenticationRequired")(),
      enrol: async () =>
        (await prompt.ask())
          ? gateway.enrol()
          : failing("reauthenticationRequired")(),
    },
    reauthentication: {
      prompt,
      gateway: {
        ...noReauthentication.gateway,
        methods: () => ok({ passkey: true, password: true, code: true }),
        ...verification,
      },
    },
  });
  await press(pressed);
};
const verifyDialog = () =>
  screen.findByRole("dialog", { name: "Verify that it is you" });
const codeDialog = () => screen.findByRole("dialog", { name: "Disable TOTP" });

test("verifies the member with the password and a code before it asks for the code of the change", async () => {
  const sent: unknown[] = [];
  const answers = [failing("invalid"), () => ok(null)];
  await showStale({
    withPassword: (password, code) => {
      sent.push([password, code]);
      return (answers.shift() ?? unexpected)();
    },
  });
  await verifyDialog();
  await enter(/^Password/u, "correct horse battery");
  await enter(/^TOTP code/u, "123456");
  await press("Verify");
  expect((await screen.findByRole("alert")).textContent).toContain(
    "The password or the code is wrong",
  );
  await enter(/^Password/u, "correct horse battery");
  await enter(/^TOTP code/u, "654321");
  await press("Verify");

  await codeDialog();
  expect(sent).toEqual([
    ["correct horse battery", "123456"],
    ["correct horse battery", "654321"],
  ]);
});

// React holds back the state of a second form action until the first one ends, and the first waits for this dialog.
test("says that the password is wrong while a form waits for the verification", async () => {
  const answers = [failing("invalid"), () => ok(null)];
  await showStale(
    {
      methods: () => ok({ passkey: false, password: true, code: false }),
      withPassword: () => (answers.shift() ?? unexpected)(),
    },
    { pressed: "Set up TOTP", status: disabled },
  );
  await enter(/^Password/u, "a wrong password");
  await press("Verify");
  expect((await screen.findByRole("alert")).textContent).toContain(
    "This password is wrong.",
  );
  await enter(/^Password/u, "correct horse battery");
  await press("Verify");

  expect(
    await screen.findByRole("img", {
      name: "QR code for the authenticator App",
    }),
  ).toBeDefined();
});

test("verifies the member with a passkey", async () => {
  await showStale({
    methods: () => ok({ passkey: true, password: false, code: false }),
    withPasskey: () => ok(null),
  });
  await press("Verify with a passkey");

  expect(await codeDialog()).toBeDefined();
});

test("does not start the change when the member cancels the verification", async () => {
  await showStale({});
  await verifyDialog();
  await press("Cancel");

  expect(await screen.findByRole("alert")).toBeDefined();
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("loads how the member can verify again after an error", async () => {
  const answers = [failing("unavailable")];
  await showStale({
    methods: () =>
      (
        answers.shift() ??
        (() => ok({ passkey: true, password: false, code: false }))
      )(),
  });
  await press("Try again");

  expect(
    await screen.findByRole("button", { name: "Verify with a passkey" }),
  ).toBeDefined();
});

test("lets a member without a password or a passkey sign in again", async () => {
  await showStale({
    methods: () => ok({ passkey: false, password: false, code: false }),
  });
  const dialog = within(await verifyDialog());
  fireEvent.click(await dialog.findByRole("button", { name: "Sign out" }));

  await title("Sign in");
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("says why the sign-out failed while a form waits for the verification", async () => {
  const answers = [failing("unavailable"), () => ok(null)];
  await showStale(
    { methods: () => ok({ passkey: false, password: false, code: false }) },
    {
      pressed: "Set up TOTP",
      status: disabled,
      identity: { signOut: () => (answers.shift() ?? unexpected)() },
    },
  );
  const dialog = within(await verifyDialog());
  fireEvent.click(await dialog.findByRole("button", { name: "Sign out" }));
  expect(await dialog.findByRole("alert")).toBeDefined();
  fireEvent.click(await dialog.findByRole("button", { name: "Sign out" }));

  await title("Sign in");
});

test("shows the sign-in page when the session ended before the verification", async () => {
  await showStale({ withPassword: failing("unauthenticated") });
  await enter(/^Password/u, "correct horse battery");
  await enter(/^TOTP code/u, "123456");
  await press("Verify");

  await title("Sign in");
});
