import { useLingui } from "@lingui/react";
import type {
  LinkSignIn,
  signInWithLink,
} from "@selah/core/application/identity";
import type { AppErrorKind } from "@selah/core/application/result";
import { Banner } from "@selah/ui/Banner";
import { Button } from "@selah/ui/Button";
import { Form } from "@selah/ui/Form";
import { useActionState } from "react";
import { errors } from "./errors";
import { PageTitle } from "./PageTitle";
import type { SignInNotice } from "./SignIn";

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

const refusals: Partial<Record<AppErrorKind, SignInNotice>> = {
  notFound: "linkUnusable",
  passkeyRequired: "passkeyRequired",
};

/** The member presses the button, so a program that opens the link in the mail does not use it. */
export default function SignInWithLink({
  signInWithLink,
  token,
  onAccepted,
  onRefused,
}: {
  readonly signInWithLink: SignInWithLinkAction;
  readonly token: string;
  readonly onAccepted: (signIn: LinkSignIn) => void;
  /** The link signs nobody in anymore, so the member goes on at the sign-in page. */
  readonly onRefused: (notice: SignInNotice) => void;
}) {
  const { _ } = useLingui();
  const [failure, submit, pending] = useActionState(
    async (_previous: AppErrorKind | null) => {
      const result = await signInWithLink(token);
      if (result.ok) {
        onAccepted(result.value);
        return null;
      }
      const { kind } = result.error;
      const notice = refusals[kind];
      if (notice) onRefused(notice);
      return kind;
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
