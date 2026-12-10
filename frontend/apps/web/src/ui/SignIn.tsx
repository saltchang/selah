import { useLingui } from "@lingui/react";
import type { signIn } from "@selah/core/application/identity";
import type { AppErrorKind } from "@selah/core/application/result";
import { useActionState } from "react";
import { errors, type Message } from "./errors";
import { textOf } from "./form";

export type SignInAction = ReturnType<typeof signIn>;

const messages = {
  title: /*i18n*/ { id: "identity.signIn.title", message: "Sign in" },
  passwordSet: /*i18n*/ {
    id: "identity.signIn.passwordSet",
    message: "The password is set. Sign in with it.",
  },
  email: /*i18n*/ { id: "identity.email", message: "Email" },
  password: /*i18n*/ { id: "identity.password", message: "Password" },
  submit: /*i18n*/ { id: "identity.signIn.submit", message: "Sign in" },
  mismatch: /*i18n*/ {
    id: "identity.signIn.mismatch",
    message: "The email and the password do not match.",
  },
};

const failures: Record<AppErrorKind, Message> = {
  ...errors,
  unauthenticated: messages.mismatch,
  invalid: messages.mismatch,
};

interface Attempt {
  readonly email: string;
  readonly failure: AppErrorKind | null;
}

export function SignIn({
  signIn,
  passwordSet,
  onSignedIn,
}: {
  readonly signIn: SignInAction;
  readonly passwordSet: boolean;
  readonly onSignedIn: () => void;
}) {
  const { _ } = useLingui();
  const [attempt, submit, pending] = useActionState(
    async (_previous: Attempt, form: Readonly<FormData>): Promise<Attempt> => {
      const email = textOf(form, "email");
      const result = await signIn(email, textOf(form, "password"));
      if (result.ok) onSignedIn();
      return { email, failure: result.ok ? null : result.error.kind };
    },
    { email: "", failure: null },
  );

  return (
    <form action={submit}>
      <h1>{_(messages.title)}</h1>
      {passwordSet && !attempt.failure && (
        <output>{_(messages.passwordSet)}</output>
      )}
      {attempt.failure && <p role="alert">{_(failures[attempt.failure])}</p>}
      <p>
        <label htmlFor="email">{_(messages.email)}</label>{" "}
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="username"
          spellCheck={false}
          defaultValue={attempt.email}
          required
        />
      </p>
      <p>
        <label htmlFor="current-password">{_(messages.password)}</label>{" "}
        <input
          id="current-password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
        />
      </p>
      <button type="submit" disabled={pending}>
        {_(messages.submit)}
      </button>
    </form>
  );
}
