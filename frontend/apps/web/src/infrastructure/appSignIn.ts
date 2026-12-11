import type { AppSignInRequest } from "@selah/core/application/identity";
import type { Result } from "@selah/core/application/result";

export const appSignInRequestOf = ({
  pathname,
  hash,
}: Readonly<Pick<Location, "pathname" | "hash">>): AppSignInRequest | null => {
  if (pathname !== "/app-sign-in") return null;
  const fragment = new URLSearchParams(hash.slice(1));
  const codeChallenge = fragment.get("code_challenge");
  const state = fragment.get("state");
  return codeChallenge && state ? { codeChallenge, state } : null;
};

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
