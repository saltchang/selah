import { useLingui } from "@lingui/react";
import type { setPassword } from "@selah/core/application/identity";
import type { AppErrorKind } from "@selah/core/application/result";
import { useActionState } from "react";
import { errors, type Message } from "./errors";
import { textOf } from "./form";

export type SetPasswordAction = ReturnType<typeof setPassword>;

const messages = {
  title: /*i18n*/ {
    id: "identity.setPassword.title",
    message: "Set your password",
  },
  password: /*i18n*/ {
    id: "identity.setPassword.password",
    message: "New password",
  },
  rule: /*i18n*/ {
    id: "identity.setPassword.rule",
    message: "Use 12 to 128 characters.",
  },
  submit: /*i18n*/ {
    id: "identity.setPassword.submit",
    message: "Set password",
  },
  linkUnusable: /*i18n*/ {
    id: "identity.setPassword.linkUnusable",
    message:
      "This setup link was used or is older than 30 minutes. Ask the operator for a new link.",
  },
};

const failures: Record<AppErrorKind, Message> = {
  ...errors,
  notFound: messages.linkUnusable,
  invalid: messages.rule,
};

export function SetPassword({
  setPassword,
  token,
  onPasswordSet,
}: {
  readonly setPassword: SetPasswordAction;
  readonly token: string;
  readonly onPasswordSet: () => void;
}) {
  const { _ } = useLingui();
  const [failure, submit, pending] = useActionState(
    async (_previous: AppErrorKind | null, form: Readonly<FormData>) => {
      const result = await setPassword(token, textOf(form, "password"));
      if (result.ok) onPasswordSet();
      return result.ok ? null : result.error.kind;
    },
    null,
  );

  return (
    <form action={submit}>
      <h1>{_(messages.title)}</h1>
      {failure && <p role="alert">{_(failures[failure])}</p>}
      <p>
        <label htmlFor="new-password">{_(messages.password)}</label>{" "}
        <input
          id="new-password"
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={12}
          maxLength={128}
          aria-describedby="new-password-rule"
          required
        />
      </p>
      <p id="new-password-rule">{_(messages.rule)}</p>
      <button type="submit" disabled={pending}>
        {_(messages.submit)}
      </button>
    </form>
  );
}
