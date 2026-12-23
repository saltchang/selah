const tokenAt =
  (path: string) =>
  ({ pathname, hash }: Readonly<Pick<Location, "pathname" | "hash">>) =>
    pathname === path ? new URLSearchParams(hash.slice(1)).get("token") : null;

/** The token of a setup link, which `selah create-admin` prints as `/setup-password#token=<token>`. */
export const setupTokenOf = tokenAt("/setup-password");

/** The token of a sign-in link, which the sign-in link mail holds as `/sign-in-link#token=<token>`. */
export const signInLinkTokenOf = tokenAt("/sign-in-link");

/** The token of an invitation link, which the invitation mail holds as `/invitation#token=<token>`. */
export const invitationTokenOf = tokenAt("/invitation");
