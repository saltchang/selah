import type { Role } from "./role";

export type MemberStatus = "pending" | "active" | "suspended";

export interface Member {
  readonly id: string;
  /** Null for a member who has not given a name, such as one that `selah create-admin` made. */
  readonly displayName: string | null;
  /** Null when the signed-in member's role cannot read emails. */
  readonly email: string | null;
  readonly role: Role;
  readonly status: MemberStatus;
}

export type InvitationStatus = "pending" | "accepted" | "expired" | "revoked";

export interface Invitation {
  readonly id: string;
  readonly email: string;
  readonly role: Role;
  readonly status: InvitationStatus;
  /** An RFC 3339 time. */
  readonly expiresAt: string;
  /** `notSent`: SMTP is not configured, or the server stopped trying to send the mail. */
  readonly mail: "queued" | "sent" | "notSent";
}

/** What the person who holds an invitation's link sees of it. */
export type HeldInvitation = Pick<Invitation, "email" | "status">;
