import { useLingui } from "@lingui/react";
import type { AppSignInRequest } from "@selah/core/application/identity";
import type { AppErrorKind, Result } from "@selah/core/application/result";
import { useActionState } from "react";
import { errors } from "./errors";

/** Authorizes the Tauri App and returns the deep link that hands the App authorization code to it. */
export type AuthorizeAppAction = (
  request: AppSignInRequest,
) => Promise<Result<string>>;

const messages = {
  title: /*i18n*/ {
    id: "identity.appSignIn.title",
    message: "Sign in to the selah App",
  },
  allow: /*i18n*/ {
    id: "identity.appSignIn.allow",
    message: "Allow the App to sign in",
  },
  open: /*i18n*/ {
    id: "identity.appSignIn.open",
    message: "Open the selah App",
  },
};

type Attempt =
  | { readonly link: string; readonly failure: null }
  | { readonly link: null; readonly failure: AppErrorKind | null };

export function AppSignIn({
  authorizeApp,
  request,
  onUnauthenticated,
}: {
  readonly authorizeApp: AuthorizeAppAction;
  readonly request: AppSignInRequest;
  readonly onUnauthenticated: () => void;
}) {
  const { _ } = useLingui();
  const [attempt, submit, pending] = useActionState(
    async (): Promise<Attempt> => {
      const result = await authorizeApp(request);
      if (result.ok) return { link: result.value, failure: null };
      if (result.error.kind === "unauthenticated") onUnauthenticated();
      return { link: null, failure: result.error.kind };
    },
    { link: null, failure: null },
  );

  return (
    <section>
      <h1>{_(messages.title)}</h1>
      {attempt.failure && <p role="alert">{_(errors[attempt.failure])}</p>}
      {attempt.link === null ? (
        <form action={submit}>
          <button type="submit" disabled={pending}>
            {_(messages.allow)}
          </button>
        </form>
      ) : (
        <p>
          <a href={attempt.link}>{_(messages.open)}</a>
        </p>
      )}
    </section>
  );
}
