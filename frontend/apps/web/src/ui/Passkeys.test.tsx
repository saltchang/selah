import type { Passkey, PasskeyGateway } from "@selah/core/application/passkey";
import type { AppErrorKind } from "@selah/core/application/result";
import { activate, i18n } from "@selah/i18n";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { I18nProvider } from "@lingui/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Passkeys } from "./Passkeys";

const ok = <T,>(value: T) => Promise.resolve({ ok: true as const, value });
const failing = (kind: AppErrorKind) => () =>
  Promise.resolve({ ok: false as const, error: { kind } });

const phone: Passkey = {
  id: "p1",
  name: "Phone",
  createdAt: "2026-12-01T08:00:00Z",
  lastUsedAt: null,
};

const show = (passkeys: Partial<PasskeyGateway>) => {
  const gateway: PasskeyGateway = {
    list: () => ok([phone]),
    register: () => ok(null),
    remove: () => ok(null),
    ...passkeys,
  };
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <I18nProvider i18n={i18n}>
      <QueryClientProvider client={client}>
        <Passkeys passkeys={gateway} />
      </QueryClientProvider>
    </I18nProvider>,
  );
};

const press = async (name: string) =>
  fireEvent.click(await screen.findByRole("button", { name }));

const add = async (name: string) => {
  await press("Add a passkey");
  const dialog = within(await screen.findByRole("dialog"));
  fireEvent.change(dialog.getByLabelText(/^Name/u), {
    target: { value: name },
  });
  fireEvent.click(dialog.getByRole("button", { name: "Add a passkey" }));
};

const removePhone = async () => {
  await press("Remove");
  const dialog = within(await screen.findByRole("alertdialog"));
  fireEvent.click(dialog.getByRole("button", { name: "Remove" }));
};

beforeEach(() => activate("en"));
afterEach(cleanup);

test("adds a passkey with a name and shows the new list", async () => {
  const list = vi
    .fn<PasskeyGateway["list"]>()
    .mockReturnValueOnce(ok([]))
    .mockReturnValue(ok([phone]));
  const register = vi.fn(() => ok(null));
  show({ list, register });

  await screen.findByText("You have no passkeys.");
  await add("Phone");

  await screen.findByRole("rowheader", { name: "Phone" });
  expect(register).toHaveBeenCalledWith("Phone");
  expect(screen.getByText("Not used yet")).toBeDefined();
  expect(screen.queryByRole("dialog")).toBeNull();
});

test.each<[AppErrorKind, string]>([
  ["invalid", "Enter a name of 1 to 100 characters."],
  ["alreadyExists", "This device already has one of your passkeys."],
])("keeps the name and says why after a %s error", async (kind, why) => {
  show({ register: failing(kind) });
  await add("Phone");

  expect((await screen.findByRole("alert")).textContent).toBe(why);
  expect(screen.getByRole<HTMLInputElement>("textbox").value).toBe("Phone");
});

test("closes the form and loads the list again when the session ended", async () => {
  const list = vi.fn(() => ok([phone]));
  show({ list, register: failing("unauthenticated") });
  await add("Phone");

  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await waitFor(() => expect(list).toHaveBeenCalledTimes(2));
});

test("removes a passkey after the member confirms", async () => {
  const list = vi
    .fn<PasskeyGateway["list"]>()
    .mockReturnValueOnce(ok([phone]))
    .mockReturnValue(ok([]));
  const remove = vi.fn(() => ok(null));
  show({ list, remove });
  await removePhone();

  await screen.findByText("You have no passkeys.");
  expect(remove).toHaveBeenCalledWith("p1");
});

test("says why selah keeps the member's only way to sign in", async () => {
  show({ remove: failing("alreadyExists") });
  await removePhone();

  expect((await screen.findByRole("alert")).textContent).toBe(
    "This passkey is your only way to sign in, so selah keeps it. Add another passkey first.",
  );
});

test("offers no new passkey where the client cannot create one", async () => {
  show({ register: null });

  await screen.findByText("To add a passkey, open selah in your browser.");
  expect(screen.queryByRole("button", { name: "Add a passkey" })).toBeNull();
});

test("says that the server has no passkeys", async () => {
  show({ list: failing("notFound") });

  await screen.findByText("This selah server has no passkeys.");
});

test("loads the list again after an error", async () => {
  const list = vi
    .fn<PasskeyGateway["list"]>()
    .mockImplementationOnce(failing("unavailable"))
    .mockReturnValue(ok([phone]));
  show({ list });
  await press("Try again");

  await screen.findByRole("rowheader", { name: "Phone" });
});
