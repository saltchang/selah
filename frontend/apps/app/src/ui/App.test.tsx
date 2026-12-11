import { activate } from "@selah/i18n";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import type { LibraryActions } from "web/ui/MusicWorkList";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { App, type AppConnection } from "./App";

beforeAll(() => activate("en"));
afterEach(cleanup);

type Event = Parameters<AppConnection["on"]>[0];

const connected = (overrides: Partial<AppConnection> = {}) => {
  const handlers = new Map<Event, () => void>();
  const connection: AppConnection = {
    server: () => Promise.resolve("https://selah.example.org/"),
    setServer: () => Promise.resolve(true),
    signedIn: () => Promise.resolve(false),
    signIn: () => Promise.resolve(true),
    on: (event, handler) => {
      handlers.set(event, handler);
      return Promise.resolve(() => handlers.delete(event));
    },
    ...overrides,
  };
  const emit = (event: Event) => {
    act(() => handlers.get(event)?.());
  };
  return { connection, emit, handlers };
};

const offline = {
  works: () => Promise.resolve({ ok: true, value: [] }),
};

const library = {
  offline,
  list: () =>
    Promise.resolve({
      ok: true,
      value: {
        items: [
          { id: "w1", title: "Amazing Grace", versionCount: 1, revision: 1 },
        ],
        nextCursor: null,
      },
    }),
} as unknown as LibraryActions;

const forget = () => Promise.resolve();

const heading = (name: string) =>
  screen.findByRole("heading", { level: 1, name });

test("asks for the server URL on the first start", async () => {
  const setServer = vi.fn(() => Promise.resolve(true));
  const { connection } = connected({
    server: () => Promise.resolve(null),
    setServer,
  });
  render(
    <App library={library} connection={connection} forgetDevice={forget} />,
  );

  await heading("Connect to your church's selah");
  fireEvent.change(screen.getByLabelText("Server URL"), {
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
    <App library={library} connection={connection} forgetDevice={forget} />,
  );

  await heading("Connect to your church's selah");
  fireEvent.change(screen.getByLabelText("Server URL"), {
    target: { value: "ftp://selah.example.org" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Connect" }));

  expect((await screen.findByRole("alert")).textContent).toContain(
    "https://selah.example.org",
  );
});

test("opens the browser to sign in and shows the music works once the deep link signed the member in", async () => {
  const signIn = vi.fn(() => Promise.resolve(true));
  const { connection, emit } = connected({ signIn });
  render(
    <App library={library} connection={connection} forgetDevice={forget} />,
  );

  fireEvent.click(
    await screen.findByRole("button", { name: "Sign in in the browser" }),
  );
  await vi.waitFor(() => expect(signIn).toHaveBeenCalled());
  emit("signed-in");

  await heading("Music works");
  expect(
    await screen.findByText(/Amazing Grace/, { selector: "span" }),
  ).toBeDefined();
});

test("shows the music works at once when the member signed in before", async () => {
  const { connection } = connected({ signedIn: () => Promise.resolve(true) });
  render(
    <App library={library} connection={connection} forgetDevice={forget} />,
  );

  expect(
    await screen.findByText(/Amazing Grace/, { selector: "span" }),
  ).toBeDefined();
});

test("asks the member to sign in again when the sign-in did not finish", async () => {
  const { connection, emit } = connected();
  render(
    <App library={library} connection={connection} forgetDevice={forget} />,
  );

  await heading("Sign in");
  emit("sign-in-failed");

  expect((await screen.findByRole("alert")).textContent).toBe(
    "The sign-in did not finish. Sign in again.",
  );
});

test("says when the App cannot open the browser", async () => {
  const { connection } = connected({ signIn: () => Promise.resolve(false) });
  render(
    <App library={library} connection={connection} forgetDevice={forget} />,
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
    <App library={library} connection={connection} forgetDevice={forget} />,
  );

  await screen.findByText(/Amazing Grace/, { selector: "span" });
  emit("server-outdated");

  await heading("The selah server needs an upgrade");
  expect(screen.queryByText(/Amazing Grace/, { selector: "span" })).toBeNull();
});

test("asks for an upgrade of the server when the server has no App sign-in at connect", async () => {
  const outdated = connected({ server: () => Promise.resolve(null) });
  const setServer = () => {
    outdated.emit("server-outdated");
    return Promise.resolve(false);
  };
  render(
    <App
      library={library}
      connection={{ ...outdated.connection, setServer }}
      forgetDevice={forget}
    />,
  );

  await heading("Connect to your church's selah");
  fireEvent.change(screen.getByLabelText("Server URL"), {
    target: { value: "https://selah.example.org" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Connect" }));

  await heading("The selah server needs an upgrade");
  expect(screen.queryByRole("alert")).toBeNull();
});

test("asks the member to sign in when the server ends the App session", async () => {
  const { connection } = connected({ signedIn: () => Promise.resolve(true) });
  const ended = {
    offline,
    list: () =>
      Promise.resolve({ ok: false, error: { kind: "unauthenticated" } }),
  } as unknown as LibraryActions;
  const forgetDevice = vi.fn(forget);
  render(
    <App library={ended} connection={connection} forgetDevice={forgetDevice} />,
  );

  expect(await heading("Sign in")).toBeDefined();
  expect(forgetDevice).not.toHaveBeenCalled();
});

test("deletes the offline storage and asks the member to sign in when the server revoked the session", async () => {
  const { connection } = connected({ signedIn: () => Promise.resolve(true) });
  const revoked = {
    offline,
    list: () =>
      Promise.resolve({ ok: false, error: { kind: "sessionRevoked" } }),
  } as unknown as LibraryActions;
  const forgetDevice = vi.fn(forget);
  render(
    <App
      library={revoked}
      connection={connection}
      forgetDevice={forgetDevice}
    />,
  );

  expect(await heading("Sign in")).toBeDefined();
  expect(forgetDevice).toHaveBeenCalledOnce();
});

test("stops listening to the Rust process when the App closes", async () => {
  const { connection, handlers } = connected();
  const { unmount } = render(
    <App library={library} connection={connection} forgetDevice={forget} />,
  );
  await heading("Sign in");

  unmount();

  await vi.waitFor(() => expect(handlers.size).toBe(0));
});
