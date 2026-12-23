import { afterEach, expect, test, vi } from "vitest";
import { memberGateway } from "./member";

const respond = (status: number, body: unknown) =>
  vi.stubGlobal(
    "fetch",
    vi.fn(() =>
      Promise.resolve(
        new Response(status === 204 ? null : JSON.stringify(body), {
          status,
          headers: { "content-type": "application/json" },
        }),
      ),
    ),
  );

const gateway = () =>
  memberGateway("http://selah.test", () =>
    Promise.resolve("https://selah.example.org/"),
  );

const sent = async () => {
  const request = vi.mocked(fetch).mock.calls[0]![0] as Request;
  return {
    request: `${request.method} ${request.url.replace("http://selah.test", "")}`,
    key: request.headers.get("idempotency-key"),
    body: request.body === null ? null : ((await request.json()) as unknown),
  };
};

const invitationItem = {
  id: "i1",
  email: "guest@example.com",
  role: "editor",
  status: "pending",
  expires_at: "2026-12-29T02:00:00Z",
  mail: "not_sent",
};
const invitation = {
  id: "i1",
  email: "guest@example.com",
  role: "editor",
  status: "pending",
  expiresAt: "2026-12-29T02:00:00Z",
  mail: "notSent",
};

afterEach(() => {
  vi.unstubAllGlobals();
});

test("reads the signed-in member and whether the server requires MFA", async () => {
  respond(200, { id: "m1", role: "viewer", mfa_required: false });

  expect(await gateway().currentMember()).toEqual({
    ok: true,
    value: { id: "m1", requiresMfa: false },
  });
});

test.each([
  [403, "/problems/mfa-required", "mfaRequired"],
  [403, "/problems/passkey-required", "passkeyRequired"],
  [409, "/problems/last-mfa", "lastMfa"],
  [403, "/problems/forbidden", "forbidden"],
])("tells a %i of the type %s apart", async (status, type, kind) => {
  respond(status, { type });

  expect(await gateway().currentMember()).toEqual({
    ok: false,
    error: { kind },
  });
});

test("resets the MFA of a member", async () => {
  respond(204, null);

  expect(await gateway().resetMfa("m2")).toEqual({ ok: true, value: null });
  expect(await sent()).toMatchObject({
    request: "POST /api/v1/members/m2/mfa-reset",
  });
});

test("reads a page of members", async () => {
  respond(200, {
    items: [
      {
        id: "m1",
        display_name: null,
        email: null,
        role: "viewer",
        status: "active",
      },
    ],
    next_cursor: "m1",
  });

  expect(await gateway().members(null)).toEqual({
    ok: true,
    value: {
      items: [
        {
          id: "m1",
          displayName: null,
          email: null,
          role: "viewer",
          status: "active",
        },
      ],
      nextCursor: "m1",
    },
  });
  expect((await sent()).request).toBe("GET /api/v1/members");
});

test("reads the page of invitations after the cursor", async () => {
  respond(200, { items: [invitationItem], next_cursor: null });

  expect(await gateway().invitations("i0")).toEqual({
    ok: true,
    value: { items: [invitation], nextCursor: null },
  });
  expect((await sent()).request).toBe("GET /api/v1/invitations?cursor=i0");
});

test("invites a person with the idempotency key", async () => {
  respond(201, invitationItem);

  expect(
    await gateway().invite(
      { email: "guest@example.com", role: "editor" },
      "k1",
    ),
  ).toEqual({ ok: true, value: invitation });
  expect(await sent()).toEqual({
    request: "POST /api/v1/invitations",
    key: "k1",
    body: { email: "guest@example.com", role: "editor" },
  });
});

test("says that a member has the email", async () => {
  respond(409, { type: "/problems/x", title: "x", status: 409 });

  expect(
    await gateway().invite({ email: "a@example.com", role: "viewer" }, "k1"),
  ).toEqual({ ok: false, error: { kind: "alreadyExists" } });
});

test.each([
  ["revoke", "revocation"],
  ["resend", "mail"],
] as const)("%s sends the request of the invitation", async (action, path) => {
  respond(204, null);

  expect(await gateway()[action]("i1")).toEqual({ ok: true, value: null });
  expect((await sent()).request).toBe(`POST /api/v1/invitations/i1/${path}`);
});

test("makes a link at the server's URL", async () => {
  respond(201, { token: "t1" });

  expect(await gateway().createLink("i1")).toEqual({
    ok: true,
    value: "https://selah.example.org/invitation#token=t1",
  });
  expect((await sent()).request).toBe("POST /api/v1/invitations/i1/link");
});

test("reads the invitation of a token, which only the body holds", async () => {
  respond(200, { email: "guest@example.com", status: "expired" });

  expect(await gateway().heldInvitation("t1")).toEqual({
    ok: true,
    value: { email: "guest@example.com", status: "expired" },
  });
  expect(await sent()).toEqual({
    request: "POST /api/v1/held-invitation",
    key: null,
    body: { token: "t1" },
  });
});

test("accepts an invitation with a name and a password", async () => {
  respond(204, null);

  expect(
    await gateway().accept("t1", { displayName: "Guest", password: "secret" }),
  ).toEqual({ ok: true, value: null });
  expect(await sent()).toEqual({
    request: "POST /api/v1/invitation-acceptances",
    key: null,
    body: { token: "t1", display_name: "Guest", password: "secret" },
  });
});

test("says that the server is unreachable", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.reject(new TypeError("offline"))),
  );
  const unavailable = { ok: false, error: { kind: "unavailable" } };

  expect(await gateway().members(null)).toEqual(unavailable);
  expect(await gateway().revoke("i1")).toEqual(unavailable);
});
