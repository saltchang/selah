import type { MemberGateway } from "@selah/core/application/member";
import type { AppErrorKind } from "@selah/core/application/result";
import type { Invitation, Member } from "@selah/core/domain/member";
import type { Role } from "@selah/core/domain/role";
import { activate } from "@selah/i18n";
import { clearToasts } from "@selah/ui/Toast";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { noReauthentication } from "./testReauthentication";
import { webApp } from "./App";
import type { CurrentRole } from "./queries";
import type { IdentityActions, Membership } from "./routes";
import { noLinks } from "./testLinks";
import { refusedPasskeys } from "./testPasskeys";
import { noPeople } from "./testPeople";
import { refusedTotp } from "./testTotp";
import { noRecentVersions } from "./testRecentVersions";

const ok = <T,>(value: T) => Promise.resolve({ ok: true as const, value });
const done = () => ok(null);
const failing = (kind: AppErrorKind) => () =>
  Promise.resolve({ ok: false as const, error: { kind } });
const refused = failing("unexpected");

const admin: Member = {
  id: "m1",
  displayName: "Admin",
  email: "admin@example.com",
  role: "administrator",
  status: "active",
};
const editor: Member = {
  id: "m2",
  displayName: "Editor",
  email: "editor@example.com",
  role: "editor",
  status: "active",
};
const invitation: Invitation = {
  id: "i1",
  email: "guest@example.com",
  role: "contributor",
  status: "pending",
  expiresAt: "2026-12-29T02:00:00Z",
  mail: "sent",
};
const link = "https://selah.example.org/invitation#token=t1";

const twoMembers = () => ok({ items: [admin, editor], nextCursor: null });

const roleIs =
  (role: Role): CurrentRole =>
  () =>
    ok(role);

const gateway: MemberGateway = {
  currentMember: () => ok({ id: "m1", requiresMfa: true }),
  members: () => ok({ items: [admin], nextCursor: null }),
  resetMfa: done,
  invitations: () => ok({ items: [invitation], nextCursor: null }),
  invite: () => ok(invitation),
  revoke: done,
  resend: done,
  createLink: () => ok(link),
  heldInvitation: () =>
    ok({ email: "guest@example.com", status: "pending" as const }),
  accept: done,
};

const identity: IdentityActions = {
  setPassword: done,
  signIn: () => ok("signedIn" as const),
  finishSignIn: () => ok(0),
  signOut: done,
  listSignInProviders: () => ok([]),
  signInMethods: () => ok({ signInLink: false, passkey: false }),
  requestSignInLink: done,
  signInWithLink: () => ok({ next: "signedIn" as const, app: null }),
  signInWithPasskey: failing("unexpected"),
};

const open = async (
  path: string,
  {
    role = roleIs("administrator"),
    ...members
  }: Partial<MemberGateway & { readonly role: CurrentRole }> = {},
  rest: Partial<Membership & Pick<IdentityActions, "listSignInProviders">> = {},
) => {
  const { listSignInProviders = identity.listSignInProviders, ...others } =
    rest;
  window.history.replaceState(null, "", path);
  render(
    await webApp({
      library: {
        list: () => ok({ items: [], nextCursor: null }),
        get: refused,
        search: refused,
        suggest: refused,
        searchFilters: refused,
        create: refused,
        update: refused,
        remove: refused,
        version: {
          get: refused,
          create: refused,
          update: refused,
          remove: refused,
        },
        recentVersions: noRecentVersions,
        links: noLinks,
        people: noPeople,
        role,
        scoreFiles: {
          versions: refused,
          upload: refused,
          read: refused,
          download: refused,
        },
        offline: {
          save: refused,
          works: () => ok([]),
          versions: refused,
        },
      },
      totp: refusedTotp,
      passkeys: refusedPasskeys,
      reauthentication: noReauthentication,
      membership: {
        members: { ...gateway, ...members },
        copy: () => Promise.resolve(true),
        invitationToken: "t1",
        ...others,
      },
      identity: { ...identity, listSignInProviders },
      setupToken: null,
      signInLinkToken: null,
      authorizeApp: refused,
      offer: null,
    }),
  );
  await screen.findByRole("heading", { level: 1 });
};

const press = async (name: string) => {
  fireEvent.click(await screen.findByRole("button", { name }));
};

const fill = (label: string, value: string) =>
  fireEvent.change(
    screen.getByLabelText((content) => content.startsWith(label)),
    { target: { value } },
  );

const fillEmail = async (value: string) => {
  const dialog = await screen.findByRole("dialog");
  fireEvent.change(within(dialog).getByRole("textbox", { name: /^Email/ }), {
    target: { value },
  });
};

beforeEach(() => activate("en"));
afterEach(() => {
  cleanup();
  clearToasts();
  vi.restoreAllMocks();
});

// The first import of a lazy page can take longer than the 1 second that findBy waits.
beforeAll(() =>
  Promise.all([import("./AdminMembers"), import("./AcceptInvitation")]),
);

test("an administrator opens the members' page from the home page", async () => {
  await open("/");

  fireEvent.click(await screen.findByRole("link", { name: "Administration" }));

  const heading = await screen.findByRole("heading", {
    level: 1,
    name: "Church members",
  });
  expect(window.location.pathname).toBe("/admin/members");
  await waitFor(() => expect(document.activeElement).toBe(heading));
  const members = await screen.findByRole("grid", { name: "Members" });
  expect(within(members).getByText("admin@example.com")).toBeDefined();
  expect(within(members).getByText("Active")).toBeDefined();
  const invitations = await screen.findByRole("grid", { name: "Invitations" });
  expect(within(invitations).getByText("guest@example.com")).toBeDefined();
  expect(within(invitations).getByText("Waiting for a reply")).toBeDefined();
  expect(within(invitations).getByText(/Dec 29, 2026/)).toBeDefined();
});

test.each(["editor", "contributor", "viewer"] as const)(
  "a member with the role %s sees no way to the administration area",
  async (role) => {
    const currentRole = vi.fn(roleIs(role));
    await open("/", { role: currentRole });

    await screen.findByText("You have not opened a version yet");
    await waitFor(() => expect(currentRole).toHaveBeenCalled());
    expect(screen.queryByRole("link", { name: "Administration" })).toBeNull();
  },
);

test("the members' page sends a member who is not an administrator home", async () => {
  await open("/admin/members", {
    role: roleIs("editor"),
    invitations: failing("notFound"),
  });

  await screen.findByRole("heading", { level: 1, name: "Home" });
  expect(window.location.pathname).toBe("/");
});

test("the members' page shows the sign-in page to a visitor", async () => {
  const members = {
    role: failing("unauthenticated"),
    members: failing("unauthenticated"),
    invitations: failing("unauthenticated"),
  };
  await open("/admin/members", members);

  await screen.findByRole("heading", { level: 1, name: "Sign in" });
  expect(window.location.pathname).toBe("/admin/members");
});

test("the next member to sign in sees nothing that the administrator loaded", async () => {
  const ended = failing("unauthenticated");
  const role = vi
    .fn<CurrentRole>(() => new Promise(() => {}))
    .mockImplementationOnce(roleIs("administrator"));
  const invitations = vi
    .fn<MemberGateway["invitations"]>(() => new Promise(() => {}))
    .mockImplementationOnce(gateway.invitations);
  await open("/admin/members", { role, invitations, resend: done });
  await screen.findByText("guest@example.com");

  invitations.mockImplementationOnce(ended);
  await press("Send again");
  await screen.findByRole("heading", { level: 1, name: "Sign in" });
  fill("Email", "viewer@example.com");
  fill("Password", "correct horse battery");
  await press("Sign in");

  await screen.findByRole("heading", { level: 1, name: "Church members" });
  expect(screen.queryByText("guest@example.com")).toBeNull();
});

test("the next member to sign in gets only what their own role allows", async () => {
  const role = vi.fn<CurrentRole>(roleIs("administrator"));
  const invitations = vi.fn(gateway.invitations);
  await open("/search", { role, invitations });
  await screen.findByRole("link", { name: "New music work" });
  fireEvent.click(await screen.findByRole("link", { name: "Administration" }));
  await screen.findByText("guest@example.com");

  invitations.mockImplementationOnce(failing("unauthenticated"));
  await press("Send again");
  await screen.findByRole("heading", { level: 1, name: "Sign in" });
  role.mockClear();
  role.mockImplementation(roleIs("viewer"));
  fill("Email", "viewer@example.com");
  fill("Password", "correct horse battery");
  await press("Sign in");

  await screen.findByRole("heading", { level: 1, name: "Home" });
  await screen.findByText("You have not opened a version yet");
  await waitFor(() => expect(role).toHaveBeenCalled());
  expect(screen.queryByRole("link", { name: "Administration" })).toBeNull();
  expect(screen.queryByRole("link", { name: "New music work" })).toBeNull();
});

test("the members' page turns its actions off while the device is offline", async () => {
  const network = vi.spyOn(window.navigator, "onLine", "get");
  await open("/admin/members", {
    members: twoMembers,
    invitations: () =>
      ok({ items: [{ ...invitation, mail: "notSent" }], nextCursor: null }),
  });
  await screen.findByText("guest@example.com");
  await screen.findByRole("button", { name: "Reset MFA" });
  const disabled = () =>
    ["Invite a member", "Reset MFA", "Create link", "Send again", "Revoke"].map(
      (name) => screen.getByRole("button", { name }).hasAttribute("disabled"),
    );
  expect(disabled()).toEqual([false, false, false, false, false]);

  network.mockReturnValue(false);
  fireEvent(window, new Event("offline"));
  expect(
    screen.getByText(
      "You are offline. Connect to manage members and invitations.",
    ),
  ).toBeDefined();
  expect(disabled()).toEqual([true, true, true, true, true]);

  network.mockReturnValue(true);
  fireEvent(window, new Event("online"));
  expect(screen.queryByText(/^You are offline/)).toBeNull();
  expect(disabled()).toEqual([false, false, false, false, false]);
});

test("the members' page shows its loading, empty and error states", async () => {
  await open("/admin/members", {
    members: () => new Promise(() => {}),
    invitations: () => ok({ items: [], nextCursor: null }),
  });
  expect(await screen.findByText("Loading members…")).toBeDefined();
  expect(await screen.findByText("No invitations yet.")).toBeDefined();
  cleanup();

  const answers = [refused, gateway.members];
  await open("/admin/members", { members: (c) => answers.shift()!(c) });
  expect((await screen.findByRole("alert")).textContent).toContain(
    "Something went wrong on the server.",
  );
  await press("Try again");
  expect(await screen.findByText("admin@example.com")).toBeDefined();
});

test("#126 the members' page loads and retries the signed-in member with the list", async () => {
  await open("/admin/members", {
    currentMember: () => new Promise(() => {}),
    members: twoMembers,
  });
  expect(await screen.findByText("Loading members…")).toBeDefined();
  cleanup();

  const answers = [refused, gateway.currentMember];
  await open("/admin/members", {
    currentMember: () => answers.shift()!(),
    members: twoMembers,
  });
  expect((await screen.findByRole("alert")).textContent).toContain(
    "Something went wrong on the server.",
  );
  await press("Try again");
  expect(
    await screen.findByRole("button", { name: "Reset MFA" }),
  ).toBeDefined();
  expect(screen.queryByRole("alert")).toBeNull();
});

test("the members' page says when the deployment does not require MFA", async () => {
  await open("/admin/members");
  expect(await screen.findByText(admin.email ?? "")).toBeDefined();
  expect(screen.queryByText(/does not require MFA/u)).toBeNull();
  cleanup();

  await open("/admin/members", {
    currentMember: () => ok({ id: "m1", requiresMfa: false }),
  });
  expect(await screen.findByText(/does not require MFA/u)).toBeDefined();
});

const confirmReset = async () => {
  await press("Reset MFA");
  const dialog = await screen.findByRole("alertdialog", {
    name: "Reset the MFA of “Editor”?",
  });
  fireEvent.click(within(dialog).getByRole("button", { name: "Reset MFA" }));
};

test("resets the MFA of another member after the administrator confirms", async () => {
  const answer = Promise.withResolvers<Awaited<ReturnType<typeof done>>>();
  const resetMfa = vi.fn(() => answer.promise);
  await open("/admin/members", { members: twoMembers, resetMfa });

  await press("Reset MFA");
  await screen.findByRole("alertdialog");
  expect(resetMfa).not.toHaveBeenCalled();
  await press("Cancel");
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  expect(resetMfa).not.toHaveBeenCalled();

  await confirmReset();
  expect(
    await screen.findByText("Resetting the MFA of “Editor”…"),
  ).toBeDefined();
  expect(resetMfa).toHaveBeenCalledExactlyOnceWith("m2");

  answer.resolve({ ok: true, value: null });
  expect(
    await screen.findByText("The MFA of “Editor” was reset."),
  ).toBeDefined();
  expect(screen.queryByText(/^Resetting/u)).toBeNull();
});

test("says why the MFA was not reset", async () => {
  await open("/admin/members", { members: twoMembers, resetMfa: refused });

  await confirmReset();

  expect((await screen.findByRole("alert")).textContent).toContain(
    "Something went wrong on the server.",
  );
});

test("loads the next page of members", async () => {
  await open("/admin/members", {
    members: (cursor) =>
      ok(
        cursor === null
          ? { items: [admin], nextCursor: "m1" }
          : {
              items: [{ ...admin, id: "m2", email: "second@example.com" }],
              nextCursor: null,
            },
      ),
  });

  await press("Load more");

  expect(await screen.findByText("second@example.com")).toBeDefined();
});

test("invites a person and shows the invitation", async () => {
  const lists = [
    { items: [], nextCursor: null },
    { items: [invitation], nextCursor: null },
  ];
  const invite = vi.fn(gateway.invite);
  await open("/admin/members", {
    invitations: () => ok(lists.shift()!),
    invite,
  });

  await press("Invite a member");
  await fillEmail("guest@example.com");
  await press("Send invitation");

  expect(await screen.findByText("guest@example.com")).toBeDefined();
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(invite).toHaveBeenCalledWith(
    { email: "guest@example.com", role: "viewer" },
    expect.any(String),
  );
});

test("says that a member has the email and sends the retry with the same key", async () => {
  const invite = vi.fn<MemberGateway["invite"]>(failing("alreadyExists"));
  await open("/admin/members", { invite });

  await press("Invite a member");
  await fillEmail("admin@example.com");
  await press("Send invitation");
  expect(
    await screen.findByText("A member already has this email."),
  ).toBeDefined();
  await press("Send invitation");

  await waitFor(() => expect(invite).toHaveBeenCalledTimes(2));
  expect(invite.mock.calls[0]).toEqual(invite.mock.calls[1]);
});

test("sends another email with another key after a lost response", async () => {
  const invite = vi.fn<MemberGateway["invite"]>(failing("unavailable"));
  await open("/admin/members", { invite });

  await press("Invite a member");
  await fillEmail("typo@example.com");
  await press("Send invitation");
  await screen.findByRole("alert");
  await fillEmail("right@example.com");
  await press("Send invitation");

  await waitFor(() => expect(invite).toHaveBeenCalledTimes(2));
  const [first, second] = invite.mock.calls;
  expect(second?.[0].email).toBe("right@example.com");
  expect(second?.[1]).not.toBe(first?.[1]);
});

test("sends an invitation again", async () => {
  const resend = vi.fn(done);
  await open("/admin/members", { resend });

  await press("Send again");

  expect(
    await screen.findByText(
      "The invitation has a new link. The earlier link does not work.",
    ),
  ).toBeDefined();
  expect(resend).toHaveBeenCalledWith("i1");
});

test("revokes an invitation after the administrator confirms", async () => {
  const revoke = vi.fn(done);
  await open("/admin/members", { revoke });

  await press("Revoke");
  const dialog = await screen.findByRole("alertdialog");
  expect(revoke).not.toHaveBeenCalled();
  fireEvent.click(within(dialog).getByRole("button", { name: "Revoke" }));

  await waitFor(() => expect(revoke).toHaveBeenCalledWith("i1"));
});

test("says why an action on an invitation failed", async () => {
  await open("/admin/members", { resend: failing("notFound") });

  await press("Send again");

  expect(await screen.findByText("selah cannot find this.")).toBeDefined();
});

test.each([
  [true, "Invitation link copied."],
  [false, "The browser did not copy the link. Select it and copy it."],
])("creates and copies a link (copied: %s)", async (copied, message) => {
  const copy = vi.fn(() => Promise.resolve(copied));
  await open(
    "/admin/members",
    {
      invitations: () =>
        ok({ items: [{ ...invitation, mail: "notSent" }], nextCursor: null }),
    },
    { copy },
  );

  expect(await screen.findByText("Mail not sent")).toBeDefined();
  await press("Create link");
  await screen.findByRole("dialog");
  expect(
    screen.getByLabelText<HTMLInputElement>("Invitation link", {
      selector: "input",
    }).value,
  ).toBe(link);
  await press("Copy invitation link");

  expect(await screen.findByText(message)).toBeDefined();
  expect(copy).toHaveBeenCalledWith(link);
  await press("Close");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

test("accepts an invitation with a password and goes to the sign-in page", async () => {
  const accept = vi.fn(done);
  await open("/invitation", { accept });

  expect((await screen.findByLabelText<HTMLInputElement>(/^Email/)).value).toBe(
    "guest@example.com",
  );
  fill("Name", "Guest");
  fill("Password", "correct horse battery");
  await press("Create account");

  await screen.findByRole("heading", { level: 1, name: "Sign in" });
  expect(window.location.pathname).toBe("/");
  expect(accept).toHaveBeenCalledWith("t1", {
    displayName: "Guest",
    password: "correct horse battery",
  });
});

test("shows that the link was revoked while the person filled the form", async () => {
  const held: MemberGateway["heldInvitation"][] = [
    gateway.heldInvitation,
    failing("notFound"),
  ];
  await open("/invitation", {
    heldInvitation: (token) => held.shift()!(token),
    accept: failing("notFound"),
  });

  await screen.findByLabelText(/^Email/);
  fill("Name", "Guest");
  fill("Password", "correct horse battery");
  await press("Create account");

  expect(
    await screen.findByText("This invitation link does not work anymore."),
  ).toBeDefined();
});

test.each([
  ["accepted", "This invitation link was already used."],
  ["expired", "This invitation link has expired."],
] as const)("says that the link is %s", async (status, message) => {
  await open("/invitation", {
    heldInvitation: () => ok({ email: "guest@example.com", status }),
  });

  expect(await screen.findByText(message)).toBeDefined();
  expect(screen.queryByLabelText(/^Password/)).toBeNull();
});

test("loads the invitation again after an error", async () => {
  const held = [refused, gateway.heldInvitation];
  await open("/invitation", {
    heldInvitation: (token) => held.shift()!(token),
  });

  await press("Try again");

  expect(await screen.findByLabelText(/^Email/)).toBeDefined();
});

test("says to try the invitation again in a minute after too many tries", async () => {
  await open("/invitation", { heldInvitation: failing("rateLimited") });

  expect(
    await screen.findByText("Too many tries. Try again in a minute."),
  ).toBeDefined();
});

test("offers Google on the invitation's page only when the deployment has it", async () => {
  await open("/invitation", {}, { listSignInProviders: () => ok(["google"]) });
  expect(
    (
      await screen.findByRole("link", { name: "Sign in with Google" })
    ).getAttribute("href"),
  ).toBe("/api/v1/sign-in/google");
  cleanup();

  await open("/invitation");
  await screen.findByLabelText(/^Email/);
  expect(
    screen.queryByRole("link", { name: "Sign in with Google" }),
  ).toBeNull();
});

test("the invitation's page without a token goes home", async () => {
  await open("/invitation", {}, { invitationToken: null });

  await screen.findByRole("heading", { level: 1, name: "Home" });
  expect(window.location.pathname).toBe("/");
});
