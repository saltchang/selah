import type { HeldInvitation, Invitation, Member } from "../domain/member";
import type { Role } from "../domain/role";
import type { Page } from "./library";
import type { Result } from "./result";

export interface NewInvitation {
  readonly email: string;
  readonly role: Role;
}

export interface InvitationAnswer {
  readonly displayName: string;
  readonly password: string;
}

export interface CurrentMember {
  readonly id: string;
  /** Whether the server lets administrators and editors in only with MFA. */
  readonly requiresMfa: boolean;
}

export interface MemberGateway {
  readonly currentMember: () => Promise<Result<CurrentMember>>;
  readonly members: (cursor: string | null) => Promise<Result<Page<Member>>>;
  /**
   * Removes the TOTP, the recovery codes and the passkeys of another member, and ends the member's sessions. Fails with
   * `forbidden` for the administrator's own MFA.
   */
  readonly resetMfa: (id: string) => Promise<Result<null>>;
  readonly invitations: (
    cursor: string | null,
  ) => Promise<Result<Page<Invitation>>>;
  /**
   * Fails with `alreadyExists` when a member has the email. A request again with the same key returns the invitation
   * of the first request.
   */
  readonly invite: (
    invitation: NewInvitation,
    idempotencyKey: string,
  ) => Promise<Result<Invitation>>;
  readonly revoke: (id: string) => Promise<Result<null>>;
  /** Mails a new link, which works for 7 days. The earlier link stops working. */
  readonly resend: (id: string) => Promise<Result<null>>;
  /** Returns a new link for the administrator to hand over. The earlier link stops working. */
  readonly createLink: (id: string) => Promise<Result<string>>;
  /** Fails with `notFound` when no invitation has the token. */
  readonly heldInvitation: (token: string) => Promise<Result<HeldInvitation>>;
  /** Fails with `notFound` when the invitation is not pending anymore. */
  readonly accept: (
    token: string,
    answer: InvitationAnswer,
  ) => Promise<Result<null>>;
}

export type MemberAdministration = Omit<
  MemberGateway,
  "heldInvitation" | "accept"
>;

export type InvitationAcceptance = Pick<
  MemberGateway,
  "heldInvitation" | "accept"
>;
