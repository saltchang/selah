import type { PasskeyGateway } from "@selah/core/application/passkey";
import { reauthenticationPrompt } from "@selah/core/application/reauthentication";
import type { AppErrorKind } from "@selah/core/application/result";
import type { TotpGateway } from "@selah/core/application/totp";
import { undescribedVersion } from "@selah/core/domain/undescribedVersion";
import { activate } from "@selah/i18n";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import type { LibraryActions } from "web/ui/MusicWorkList";
import type { Membership } from "web/ui/routes";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { App, type AppConnection } from "./App";

beforeAll(() => activate("en"));
afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
});

type Event = Parameters<AppConnection["on"]>[0];

const connected = (overrides: Partial<AppConnection> = {}) => {
  const handlers = new Map<Event, () => void>();
  const connection: AppConnection = {
    server: () => Promise.resolve("https://selah.example.org/"),
    setServer: () => Promise.resolve(true),
    signedIn: () => Promise.resolve(false),
    signIn: () => Promise.resolve(true),
    reauthenticate: () => Promise.resolve(true),
    on: (event, handler) => {
      handlers.set(event, handler);
      return Promise.resolve(() => handlers.delete(event));
    },
    ...overrides,
  };
  const emit = (event: Event) =>
    act(() => Promise.resolve(handlers.get(event)?.()));
  return { connection, emit, handlers };
};

const offline = {
  works: () => Promise.resolve({ ok: true, value: [] }),
};

const forget = () => Promise.resolve({ ok: true, value: null });

const library = {
  offline,
  role: () => Promise.resolve({ ok: true, value: "viewer" }),
  recentVersions: {
    list: () =>
      Promise.resolve({
        ok: true,
        value: {
          versions: [
            {
              work: { id: "w1", title: "Amazing Grace" },
              version: {
                ...undescribedVersion,
                id: "v1",
                catalogNumber: 101,
                kind: "translation",
                scoreFiles: [],
              },
            },
          ],
          isCopy: false,
        },
      }),
    forget,
  },
} as unknown as LibraryActions;

const refusing = (kind: AppErrorKind) =>
  ({
    offline,
    recentVersions: {
      list: () => Promise.resolve({ ok: false, error: { kind } }),
      forget,
    },
  }) as unknown as LibraryActions;

const unexpected = () =>
  Promise.resolve({
    ok: false as const,
    error: { kind: "unexpected" as const },
  });
const passkeys: PasskeyGateway = {
  list: unexpected,
  register: null,
  remove: unexpected,
};
const totp: TotpGateway = {
  status: () =>
    Promise.resolve({
      ok: true,
      value: { enabled: true, recoveryCodesLeft: 8 },
    }),
  ensureRecent: unexpected,
  enrol: unexpected,
  activate: unexpected,
  deactivate: unexpected,
  regenerateRecoveryCodes: unexpected,
};

const membership = {
  members: {
    heldInvitation: () =>
      Promise.resolve({
        ok: true,
        value: { email: "guest@example.com", status: "pending" },
      }),
  },
  invitationToken: "t1",
} as unknown as Membership;

const prompt = reauthenticationPrompt();

const signOut = () => Promise.resolve({ ok: true, value: null } as const);

const heading = (name: string) =>
  screen.findByRole("heading", { level: 1, name });

test("asks for the server URL on the first start", async () => {
  const setServer = vi.fn(() => Promise.resolve(true));
  const { connection } = connected({
    server: () => Promise.resolve(null),
    setServer,
  });
  render(
    <App
      totp={totp}
      passkeys={passkeys}
      library={library}
      membership={membership}
      connection={connection}
      prompt={prompt}
      signOut={signOut}
    />,
  );

  await heading("Connect to your church's selah");
  fireEvent.change(screen.getByLabelText(/^Server URL/), {
    target: { value: "https://selah.example.org" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Connect" }));

  await heading("Sign in");
  expect(setServer).toHaveBeenCalledWith("https://selah.example.org");
});

test("says how to type the server URL when the Rust process refuses it", async () => {
  const { connection } = connected({
    server: () => Promise.resolve(null),
    setServer: () => Promise.resolve(false),
  });
  render(
    <App
      totp={totp}
      passkeys={passkeys}
      library={library}
      membership={membership}
      connection={connection}
      prompt={prompt}
      signOut={signOut}
    />,
  );

  await heading("Connect to your church's selah");
  fireEvent.change(screen.getByLabelText(/^Server URL/), {
    target: { value: "ftp://selah.example.org" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Connect" }));

  expect((await screen.findByRole("alert")).textContent).toContain(
    "https://selah.example.org",
  );
});

test("opens the browser to sign in and shows the home page once the deep link signed the member in", async () => {
  const signIn = vi.fn(() => Promise.resolve(true));
  const { connection, emit } = connected({ signIn });
  render(
    <App
      totp={totp}
      passkeys={passkeys}
      library={library}
      membership={membership}
      connection={connection}
      prompt={prompt}
      signOut={signOut}
    />,
  );

  fireEvent.click(
    await screen.findByRole("button", { name: "Sign in in the browser" }),
  );
  await vi.waitFor(() => expect(signIn).toHaveBeenCalled());
  await emit("signed-in");

  await heading("Home");
  expect(
    await screen.findByText(/Amazing Grace/, { selector: "a" }),
  ).toBeDefined();
});

test("shows the home page at once when the member signed in before", async () => {
  const { connection } = connected({ signedIn: () => Promise.resolve(true) });
  render(
    <App
      totp={totp}
      passkeys={passkeys}
      library={library}
      membership={membership}
      connection={connection}
      prompt={prompt}
      signOut={signOut}
    />,
  );

  expect(
    await screen.findByText(/Amazing Grace/, { selector: "a" }),
  ).toBeDefined();
});

test("asks the member to sign in again when the sign-in did not finish", async () => {
  const { connection, emit } = connected();
  render(
    <App
      totp={totp}
      passkeys={passkeys}
      library={library}
      membership={membership}
      connection={connection}
      prompt={prompt}
      signOut={signOut}
    />,
  );

  await heading("Sign in");
  await emit("sign-in-failed");

  expect((await screen.findByRole("alert")).textContent).toBe(
    "The sign-in did not finish. Sign in again.",
  );
});

test("says when the App cannot open the browser", async () => {
  const { connection } = connected({ signIn: () => Promise.resolve(false) });
  render(
    <App
      totp={totp}
      passkeys={passkeys}
      library={library}
      membership={membership}
      connection={connection}
      prompt={prompt}
      signOut={signOut}
    />,
  );

  fireEvent.click(
    await screen.findByRole("button", { name: "Sign in in the browser" }),
  );

  expect((await screen.findByRole("alert")).textContent).toBe(
    "The App cannot open the browser.",
  );
});

test("asks for an upgrade of the server when the server's release is too old for the App", async () => {
  const { connection, emit } = connected({
    signedIn: () => Promise.resolve(true),
  });
  render(
    <App
      totp={totp}
      passkeys={passkeys}
      library={library}
      membership={membership}
      connection={connection}
      prompt={prompt}
      signOut={signOut}
    />,
  );

  await screen.findByText(/Amazing Grace/, { selector: "a" });
  await emit("server-outdated");

  await heading("The selah server needs an upgrade");
  expect(screen.queryByText(/Amazing Grace/, { selector: "a" })).toBeNull();
});

test("asks for an upgrade of the server when the server has no App sign-in at connect", async () => {
  const outdated = connected({ server: () => Promise.resolve(null) });
  const setServer = () => {
    outdated.handlers.get("server-outdated")?.();
    return Promise.resolve(false);
  };
  render(
    <App
      totp={totp}
      passkeys={passkeys}
      library={library}
      membership={membership}
      connection={{ ...outdated.connection, setServer }}
      prompt={prompt}
      signOut={signOut}
    />,
  );

  await heading("Connect to your church's selah");
  fireEvent.change(screen.getByLabelText(/^Server URL/), {
    target: { value: "https://selah.example.org" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Connect" }));

  await heading("The selah server needs an upgrade");
  expect(screen.queryByRole("alert")).toBeNull();
});

test("asks the member to sign in when the server ends the App session", async () => {
  const { connection } = connected({ signedIn: () => Promise.resolve(true) });
  render(
    <App
      totp={totp}
      passkeys={passkeys}
      library={refusing("unauthenticated")}
      membership={membership}
      connection={connection}
      prompt={prompt}
      signOut={signOut}
    />,
  );

  expect(await heading("Sign in")).toBeDefined();
});

test("asks the member to sign in when the server revoked the session", async () => {
  const { connection } = connected({ signedIn: () => Promise.resolve(true) });
  render(
    <App
      totp={totp}
      passkeys={passkeys}
      library={refusing("sessionRevoked")}
      membership={membership}
      connection={connection}
      prompt={prompt}
      signOut={signOut}
    />,
  );

  expect(await heading("Sign in")).toBeDefined();
});

test("stops listening to the Rust process when the App closes", async () => {
  const { connection, handlers } = connected();
  const { unmount } = render(
    <App
      totp={totp}
      passkeys={passkeys}
      library={library}
      membership={membership}
      connection={connection}
      prompt={prompt}
      signOut={signOut}
    />,
  );
  await heading("Sign in");

  unmount();

  await vi.waitFor(() => expect(handlers.size).toBe(0));
});

test("asks for an update of the App when the server's release is newer than the App supports", async () => {
  const { connection, emit } = connected({
    signedIn: () => Promise.resolve(true),
  });
  render(
    <App
      totp={totp}
      passkeys={passkeys}
      library={library}
      membership={membership}
      connection={connection}
      prompt={prompt}
      signOut={signOut}
    />,
  );

  await screen.findByText(/Amazing Grace/, { selector: "a" });
  await emit("app-outdated");

  await heading("The App needs an update");
  expect(screen.queryByText(/needs an upgrade/)).toBeNull();
});

test("signs the member out and shows the sign-in screen", async () => {
  const signingOut = vi.fn(signOut);
  const { connection } = connected({ signedIn: () => Promise.resolve(true) });
  render(
    <App
      totp={totp}
      passkeys={passkeys}
      library={library}
      membership={membership}
      connection={connection}
      prompt={prompt}
      signOut={signingOut}
    />,
  );

  fireEvent.click(await screen.findByRole("button", { name: "Sign out" }));

  await heading("Sign in");
  expect(signingOut).toHaveBeenCalled();
  expect(screen.queryByRole("button", { name: "Sign out" })).toBeNull();
});

test("stays signed in and says why when the server cannot sign the member out", async () => {
  const { connection } = connected({ signedIn: () => Promise.resolve(true) });
  render(
    <App
      totp={totp}
      passkeys={passkeys}
      library={library}
      membership={membership}
      connection={connection}
      prompt={prompt}
      signOut={() =>
        Promise.resolve({ ok: false, error: { kind: "unavailable" } })
      }
    />,
  );

  fireEvent.click(await screen.findByRole("button", { name: "Sign out" }));

  expect(await screen.findByRole("alert")).toBeDefined();
  expect(screen.getByRole("heading", { level: 1, name: "Home" })).toBeDefined();
});

test("shows the page not found at the URL of a page that only the web client has", async () => {
  window.history.replaceState(null, "", "/setup-password");
  const { connection } = connected({ signedIn: () => Promise.resolve(true) });
  render(
    <App
      totp={totp}
      passkeys={passkeys}
      library={library}
      membership={membership}
      connection={connection}
      prompt={prompt}
      signOut={signOut}
    />,
  );

  expect(await heading("Page not found")).toBeDefined();
});

test("opens the personal settings of a signed-in member", async () => {
  window.history.replaceState(null, "", "/");
  const { connection } = connected({ signedIn: () => Promise.resolve(true) });
  render(
    <App
      totp={totp}
      passkeys={passkeys}
      library={library}
      membership={membership}
      connection={connection}
      prompt={prompt}
      signOut={signOut}
    />,
  );

  fireEvent.click(
    await screen.findByRole("link", { name: "Personal settings" }),
  );

  await heading("Personal settings");
  expect(await screen.findByText("Recovery codes left: 8")).toBeDefined();
});

test("opens an invitation link without a sign-in, and offers no Google sign-in", async () => {
  window.history.replaceState(null, "", "/invitation");
  const { connection } = connected();
  render(
    <App
      totp={totp}
      passkeys={passkeys}
      library={library}
      membership={membership}
      connection={connection}
      prompt={prompt}
      signOut={signOut}
    />,
  );

  await heading("Accept the invitation");
  expect((await screen.findByLabelText<HTMLInputElement>(/^Email/)).value).toBe(
    "guest@example.com",
  );
  expect(screen.queryByRole("link", { name: /Google/ })).toBeNull();
});

/** Presses "Set up TOTP", a form action that waits for the verification. */
const setUpTotp = async (connection: AppConnection) => {
  const answers: boolean[] = [];
  window.history.replaceState(null, "", "/settings");
  render(
    <App
      totp={{
        ...totp,
        status: () =>
          Promise.resolve({
            ok: true,
            value: { enabled: false, recoveryCodesLeft: 0 },
          }),
        enrol: async () => {
          answers.push(await prompt.ask());
          return unexpected();
        },
      }}
      passkeys={passkeys}
      library={library}
      membership={membership}
      connection={connection}
      prompt={prompt}
      signOut={signOut}
    />,
  );
  fireEvent.click(await screen.findByRole("button", { name: "Set up TOTP" }));
  return answers;
};
const verifyButton = () =>
  screen.findByRole<HTMLButtonElement>("button", {
    name: "Verify in the browser",
  });

test("verifies the member again in the browser, also after a failure", async () => {
  const reauthenticate = vi.fn(() => Promise.resolve(true));
  const { connection, emit } = connected({
    signedIn: () => Promise.resolve(true),
    reauthenticate,
  });
  const answers = await setUpTotp(connection);

  fireEvent.click(await verifyButton());
  await vi.waitFor(() => expect(reauthenticate).toHaveBeenCalledOnce());
  await emit("reauthentication-failed");
  expect((await screen.findByRole("alert")).textContent).toContain(
    "selah could not verify you.",
  );
  await vi.waitFor(async () =>
    expect((await verifyButton()).disabled).toBe(false),
  );
  fireEvent.click(await verifyButton());
  await vi.waitFor(() => expect(reauthenticate).toHaveBeenCalledTimes(2));
  await emit("reauthenticated");

  await vi.waitFor(() => expect(answers).toEqual([true]));
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("says that the browser did not open to verify the member", async () => {
  const { connection } = connected({
    signedIn: () => Promise.resolve(true),
    reauthenticate: () => Promise.resolve(false),
  });
  await setUpTotp(connection);

  fireEvent.click(await verifyButton());

  expect((await screen.findByRole("alert")).textContent).toContain(
    "The App cannot open the browser.",
  );
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(prompt.isOpen()).toBe(false);
});
