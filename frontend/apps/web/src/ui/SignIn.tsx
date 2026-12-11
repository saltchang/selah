import { useLingui } from "@lingui/react";
import type {
  listSignInProviders,
  signIn,
} from "@selah/core/application/identity";
import type { AppErrorKind } from "@selah/core/application/result";
import { useQuery } from "@tanstack/react-query";
import { useActionState } from "react";
import { errors, type Message } from "./errors";
import { textOf } from "./form";

export type SignInAction = ReturnType<typeof signIn>;
export type ListSignInProviders = ReturnType<typeof listSignInProviders>;

const messages = {
  title: /*i18n*/ { id: "identity.signIn.title", message: "Sign in" },
  passwordSet: /*i18n*/ {
    id: "identity.signIn.passwordSet",
    message: "The password is set. Sign in with it.",
  },
  email: /*i18n*/ { id: "identity.email", message: "Email" },
  password: /*i18n*/ { id: "identity.password", message: "Password" },
  submit: /*i18n*/ { id: "identity.signIn.submit", message: "Sign in" },
  google: /*i18n*/ {
    id: "identity.signIn.google",
    message: "Sign in with Google",
  },
  providerFailed: /*i18n*/ {
    id: "identity.signIn.providerFailed",
    message:
      "Signing in with Google failed. The email of the Google account must be a member's email. Try again later, or sign in with a password.",
  },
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
  listProviders,
  passwordSet,
  providerFailed,
  onSignedIn,
}: {
  readonly signIn: SignInAction;
  readonly listProviders: ListSignInProviders;
  readonly passwordSet: boolean;
  readonly providerFailed: boolean;
  readonly onSignedIn: () => void;
}) {
  const { _ } = useLingui();
  // Without the list, the page offers only the password, so a provider failure never blocks it.
  const { data: providers = [] } = useQuery({
    queryKey: ["signInProviders"],
    queryFn: async () => {
      const result = await listProviders();
      return result.ok ? result.value : [];
    },
  });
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
      {providerFailed && !attempt.failure && (
        <p role="alert">{_(messages.providerFailed)}</p>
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
      {providers.includes("google") && (
        <p>
          <a href="/api/v1/sign-in/google">{_(messages.google)}</a>
        </p>
      )}
    </form>
  );
}
