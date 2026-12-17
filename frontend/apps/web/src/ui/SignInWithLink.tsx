import { useLingui } from "@lingui/react";
import type {
  AppSignInRequest,
  signInWithLink,
} from "@selah/core/application/identity";
import type { AppErrorKind } from "@selah/core/application/result";
import { Banner } from "@selah/ui/Banner";
import { Button } from "@selah/ui/Button";
import { Form } from "@selah/ui/Form";
import { useActionState } from "react";
import { errors } from "./errors";
import { PageTitle } from "./PageTitle";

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
    <Form action={submit}>
      <PageTitle>{_(messages.title)}</PageTitle>
      {failure && <Banner tone="danger">{_(errors[failure])}</Banner>}
      <div>
        <Button type="submit" isDisabled={pending}>
          {_(messages.submit)}
        </Button>
      </div>
    </Form>
  );
}
