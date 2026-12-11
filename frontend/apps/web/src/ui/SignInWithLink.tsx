import { useLingui } from "@lingui/react";
import type {
  AppSignInRequest,
  signInWithLink,
} from "@selah/core/application/identity";
import type { AppErrorKind } from "@selah/core/application/result";
import { useActionState } from "react";
import { errors } from "./errors";

export type SignInWithLinkAction = ReturnType<typeof signInWithLink>;

const messages = {
  title: /*i18n*/ {
    id: "identity.signInWithLink.title",
    message: "Sign in with the link",
  },
  submit: /*i18n*/ {
    id: "identity.signInWithLink.submit",
    message: "Sign in",
  },
};

/** The member presses the button, so a program that opens the link in the mail does not use it. */
export function SignInWithLink({
  signInWithLink,
  token,
  onSignedIn,
  onUnusable,
}: {
  readonly signInWithLink: SignInWithLinkAction;
  readonly token: string;
  /** Receives the App sign-in request that the browser carried to this sign-in, if any. */
  readonly onSignedIn: (app: AppSignInRequest | null) => void;
  readonly onUnusable: () => void;
}) {
  const { _ } = useLingui();
  const [failure, submit, pending] = useActionState(
    async (_previous: AppErrorKind | null) => {
      const result = await signInWithLink(token);
      if (result.ok) onSignedIn(result.value);
      if (!result.ok && result.error.kind === "notFound") onUnusable();
      return result.ok ? null : result.error.kind;
    },
    null,
  );

  return (
    <form action={submit}>
      <h1>{_(messages.title)}</h1>
      {failure && <p role="alert">{_(errors[failure])}</p>}
      <button type="submit" disabled={pending}>
        {_(messages.submit)}
      </button>
    </form>
  );
}
