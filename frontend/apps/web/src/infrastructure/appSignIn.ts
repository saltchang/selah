import type { AppSignInRequest } from "@selah/core/application/identity";
import type { EnsureRecent } from "@selah/core/application/reauthentication";
import type { Result } from "@selah/core/application/result";

/**
 * Authorizes the App with the request's code challenge and returns the deep link that hands the code to it. When the
 * App asks to verify the member again, this does so first.
 */
export const appLinkFor =
  (
    authorizeApp: (codeChallenge: string) => Promise<Result<string>>,
    ensureRecent: EnsureRecent,
  ) =>
  async ({
    codeChallenge,
    state,
    reauthenticate = false,
  }: AppSignInRequest): Promise<Result<string>> => {
    const recent = reauthenticate ? await ensureRecent() : null;
    if (recent?.ok === false) return recent;
    const result = await authorizeApp(codeChallenge);
    return result.ok
      ? {
          ok: true,
          value: `selah://app-sign-in?${new URLSearchParams({ code: result.value, state }).toString()}`,
        }
      : result;
  };
