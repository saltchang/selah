/** The token of a setup link, which `selah create-admin` prints as `/setup-password#token=<token>`. */
export const setupTokenOf = ({
  pathname,
  hash,
}: Readonly<Pick<Location, "pathname" | "hash">>): string | null =>
  pathname === "/setup-password"
    ? new URLSearchParams(hash.slice(1)).get("token")
    : null;

/** Whether the server sent the browser to `/sign-in-failed` after a sign-in at a provider failed. */
export const signInFailedAt = ({
  pathname,
}: Readonly<Pick<Location, "pathname">>): boolean =>
  pathname === "/sign-in-failed";
