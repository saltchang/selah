import { useLingui } from "@lingui/react";
import type { InvitationAcceptance } from "@selah/core/application/member";
import type { AppErrorKind } from "@selah/core/application/result";
import type { InvitationStatus } from "@selah/core/domain/member";
import { Banner } from "@selah/ui/Banner";
import { Button } from "@selah/ui/Button";
import { Form } from "@selah/ui/Form";
import { Link } from "@selah/ui/Link";
import { StateView } from "@selah/ui/StateView";
import { TextField } from "@selah/ui/TextField";
import { useQuery } from "@tanstack/react-query";
import { useActionState } from "react";
import { errors, LoadError, type Message } from "./errors";
import { textOf } from "./form";
import { PageTitle } from "./PageTitle";

const messages = {
  title: /*i18n*/ {
    id: "identity.invitation.title",
    message: "Accept the invitation",
  },
  loading: /*i18n*/ {
    id: "identity.invitation.loading",
    message: "Loading the invitation…",
  },
  accepted: /*i18n*/ {
    id: "identity.invitation.accepted",
    message: "This invitation link was already used.",
  },
  expired: /*i18n*/ {
    id: "identity.invitation.expired",
    message: "This invitation link has expired.",
  },
  revoked: /*i18n*/ {
    id: "identity.invitation.revoked",
    message: "This invitation link does not work anymore.",
  },
  askForNew: /*i18n*/ {
    id: "identity.invitation.askForNew",
    message: "Ask an administrator of your church for a new invitation.",
  },
  signIn: /*i18n*/ {
    id: "identity.invitation.signIn",
    message: "Go to the sign-in page",
  },
  retry: /*i18n*/ { id: "common.retry", message: "Try again" },
  email: /*i18n*/ { id: "identity.email", message: "Email" },
  name: /*i18n*/ { id: "identity.invitation.name", message: "Name" },
  nameHint: /*i18n*/ {
    id: "identity.invitation.nameHint",
    message: "Other members see this name.",
  },
  password: /*i18n*/ {
    id: "identity.invitation.password",
    message: "Password",
  },
  rule: /*i18n*/ {
    id: "identity.setPassword.rule",
    message: "Use 12 to 128 characters.",
  },
  invalid: /*i18n*/ {
    id: "identity.invitation.invalid",
    message:
      "Enter a name of 1 to 100 characters and a password of 12 to 128 characters.",
  },
  submit: /*i18n*/ {
    id: "identity.invitation.submit",
    message: "Create account",
  },
  google: /*i18n*/ {
    id: "identity.signIn.google",
    message: "Sign in with Google",
  },
  googleHint: /*i18n*/ {
    id: "identity.invitation.googleHint",
    message:
      "Use the Google account with the email above. If the sign-in fails, set a password instead.",
  },
  rateLimited: /*i18n*/ {
    id: "identity.invitation.rateLimited",
    message: "Too many tries. Try again in a minute.",
  },
};

const loadFailures: Record<AppErrorKind, Message> = {
  ...errors,
  rateLimited: messages.rateLimited,
};

const failures: Record<AppErrorKind, Message> = {
  ...loadFailures,
  invalid: messages.invalid,
  notFound: messages.revoked,
};

const closed: Record<Exclude<InvitationStatus, "pending">, Message> = {
  accepted: messages.accepted,
  expired: messages.expired,
  revoked: messages.revoked,
};

export interface AcceptInvitationProps {
  readonly invitation: InvitationAcceptance;
  readonly token: string;
  /** The URL that starts a sign-in with Google, or null where the page cannot offer one. */
  readonly googleUrl: string | null;
  readonly onAccepted: () => void;
}

interface Attempt {
  readonly displayName: string;
  readonly failure: AppErrorKind | null;
}

function Fields({
  email,
  displayName,
}: Readonly<{ email: string; displayName: string }>) {
  const { _ } = useLingui();
  return (
    <>
      {/* autoComplete="username" lets a password manager save the password with this email. */}
      <TextField
        label={_(messages.email)}
        name="email"
        type="email"
        autoComplete="username"
        value={email}
        isReadOnly
      />
      <TextField
        label={_(messages.name)}
        description={_(messages.nameHint)}
        name="name"
        autoComplete="name"
        maxLength={100}
        defaultValue={displayName}
        isRequired
      />
      <TextField
        label={_(messages.password)}
        description={_(messages.rule)}
        name="password"
        type="password"
        autoComplete="new-password"
        minLength={12}
        maxLength={128}
        isRequired
      />
    </>
  );
}

function GoogleSignIn({ url }: Readonly<{ url: string }>) {
  const { _ } = useLingui();
  return (
    <div className="flex flex-col gap-1 font-sans text-fs-md text-ink">
      <p>
        <Link href={url}>{_(messages.google)}</Link>
      </p>
      <p className="text-fs-xs text-ink-mute">{_(messages.googleHint)}</p>
    </div>
  );
}

function AcceptForm({
  invitation,
  token,
  googleUrl,
  onAccepted,
  email,
  onClosed,
}: AcceptInvitationProps & Readonly<{ email: string; onClosed: () => void }>) {
  const { _ } = useLingui();
  const [attempt, submit, pending] = useActionState(
    async (_previous: Attempt, form: Readonly<FormData>): Promise<Attempt> => {
      const displayName = textOf(form, "name");
      const password = textOf(form, "password");
      const result = await invitation.accept(token, { displayName, password });
      if (result.ok) {
        onAccepted();
        return { displayName, failure: null };
      }
      if (result.error.kind === "notFound") onClosed();
      return { displayName, failure: result.error.kind };
    },
    { displayName: "", failure: null },
  );

  return (
    <>
      <Form action={submit}>
        {attempt.failure && (
          <Banner tone="danger">{_(failures[attempt.failure])}</Banner>
        )}
        <Fields email={email} displayName={attempt.displayName} />
        <div>
          <Button type="submit" isDisabled={pending}>
            {_(messages.submit)}
          </Button>
        </div>
      </Form>
      {googleUrl !== null && <GoogleSignIn url={googleUrl} />}
    </>
  );
}

function Closed({
  status,
}: Readonly<{ status: Exclude<InvitationStatus, "pending"> }>) {
  const { _ } = useLingui();
  return (
    <>
      <StateView
        state="error"
        title={_(closed[status])}
        description={status === "accepted" ? undefined : _(messages.askForNew)}
      />
      {status === "accepted" && (
        <p className="font-sans text-fs-md">
          <Link href="/">{_(messages.signIn)}</Link>
        </p>
      )}
    </>
  );
}

export default function AcceptInvitation(props: AcceptInvitationProps) {
  const { _ } = useLingui();
  const { invitation, token } = props;
  const query = useQuery({
    queryKey: ["held-invitation", token],
    queryFn: async () => {
      const result = await invitation.heldInvitation(token);
      if (result.ok) return result.value;
      if (result.error.kind === "notFound")
        return { email: "", status: "revoked" as const };
      throw new LoadError(result.error);
    },
    // Loading again while the person types would replace the form.
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const held = query.data;

  return (
    <section className="flex flex-col gap-6">
      <PageTitle>{_(messages.title)}</PageTitle>
      {query.isLoading && (
        <StateView state="loading" title={_(messages.loading)} />
      )}
      {query.error instanceof LoadError && (
        <StateView
          state="error"
          title={_(loadFailures[query.error.appError.kind])}
          action={
            <Button
              variant="secondary"
              isDisabled={query.isFetching}
              onPress={() => void query.refetch()}
            >
              {_(messages.retry)}
            </Button>
          }
        />
      )}
      {held?.status === "pending" && (
        <AcceptForm
          {...props}
          email={held.email}
          onClosed={() => void query.refetch()}
        />
      )}
      {held && held.status !== "pending" && <Closed status={held.status} />}
    </section>
  );
}
