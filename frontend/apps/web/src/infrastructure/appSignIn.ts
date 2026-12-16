import type { AppSignInRequest } from "@selah/core/application/identity";
import type { Result } from "@selah/core/application/result";

/** Authorizes the App with the request's code challenge and returns the deep link that hands the code to it. */
export const appLinkFor =
  (authorizeApp: (codeChallenge: string) => Promise<Result<string>>) =>
  async ({
    codeChallenge,
    state,
  }: AppSignInRequest): Promise<Result<string>> => {
    const result = await authorizeApp(codeChallenge);
    return result.ok
      ? {
          ok: true,
          value: `selah://app-sign-in?${new URLSearchParams({ code: result.value, state }).toString()}`,
        }
      : result;
  };
