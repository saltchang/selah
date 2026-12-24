import { createApiClient, type Fetch, type Schemas } from "@selah/api-client";
import type { MemberGateway } from "@selah/core/application/member";
import type { Invitation, Member } from "@selah/core/domain/member";
import { answered, done } from "./problem";

const mails = { queued: "queued", sent: "sent", not_sent: "notSent" } as const;

const toMember = ({
  id,
  display_name,
  email,
  role,
  status,
}: Readonly<Schemas["MemberItem"]>): Member => ({
  id,
  displayName: display_name,
  email,
  role,
  status,
});

const toInvitation = ({
  id,
  email,
  role,
  status,
  expires_at,
  mail,
}: Readonly<Schemas["InvitationItem"]>): Invitation => ({
  id,
  email,
  role,
  status,
  expiresAt: expires_at,
  mail: mails[mail],
});

const toPage =
  <Data, Item>(toItem: (data: Data) => Item) =>
  ({
    items,
    next_cursor,
  }: Readonly<{ items: readonly Data[]; next_cursor: string | null }>) => ({
    items: items.map(toItem),
    nextCursor: next_cursor,
  });

/**
 * `serverUrl` gives the URL that people open the server at, which starts an invitation link. In the Tauri App, it is
 * not the origin of the page.
 */
export const memberGateway = (
  baseUrl: string,
  serverUrl: () => Promise<string>,
  fetch?: Fetch,
): MemberGateway => {
  const client = createApiClient(baseUrl, fetch);
  const page = (cursor: string | null) => ({
    params: { query: cursor === null ? {} : { cursor } },
  });
  const at = (id: string) => ({ params: { path: { id } } });
  return {
    currentMember: () =>
      answered(client.GET("/api/v1/me"), ({ id, mfa_required }) => ({
        id,
        requiresMfa: mfa_required,
      })),
    members: (cursor) =>
      answered(client.GET("/api/v1/members", page(cursor)), toPage(toMember)),
    resetMfa: (id) =>
      done(client.POST("/api/v1/members/{id}/mfa-reset", at(id))),
    invitations: (cursor) =>
      answered(
        client.GET("/api/v1/invitations", page(cursor)),
        toPage(toInvitation),
      ),
    invite: (invitation, idempotencyKey) =>
      answered(
        client.POST("/api/v1/invitations", {
          params: { header: { "Idempotency-Key": idempotencyKey } },
          body: invitation,
        }),
        toInvitation,
      ),
    revoke: (id) =>
      done(client.POST("/api/v1/invitations/{id}/revocation", at(id))),
    resend: (id) => done(client.POST("/api/v1/invitations/{id}/mail", at(id))),
    createLink: (id) =>
      answered(
        client.POST("/api/v1/invitations/{id}/link", at(id)),
        async ({ token }) =>
          new URL(`/invitation#token=${token}`, await serverUrl()).href,
      ),
    heldInvitation: (token) =>
      answered(
        client.POST("/api/v1/held-invitation", { body: { token } }),
        ({ email, status }) => ({ email, status }),
      ),
    accept: (token, { displayName, password }) =>
      done(
        client.POST("/api/v1/invitation-acceptances", {
          body: { token, display_name: displayName, password },
        }),
      ),
  };
};
