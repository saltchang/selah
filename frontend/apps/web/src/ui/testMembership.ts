import type { Membership } from "./routes";

const refused = () =>
  Promise.resolve({
    ok: false as const,
    error: { kind: "unexpected" as const },
  });

/** The membership of a test whose screens do not use it. */
export const refusedMembership: Membership = {
  members: {
    currentMember: refused,
    members: refused,
    resetMfa: refused,
    invitations: refused,
    invite: refused,
    revoke: refused,
    resend: refused,
    createLink: refused,
    heldInvitation: refused,
    accept: refused,
  },
  copy: () => Promise.resolve(false),
  invitationToken: null,
};
