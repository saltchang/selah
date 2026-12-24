import { useLingui } from "@lingui/react";
import type { setPassword } from "@selah/core/application/identity";
import type { AppErrorKind } from "@selah/core/application/result";
import { Banner } from "@selah/ui/Banner";
import { Button } from "@selah/ui/Button";
import { Form } from "@selah/ui/Form";
import { TextField } from "@selah/ui/TextField";
import { useActionState } from "react";
import { errors, type Message } from "./errors";
import { textOf } from "./form";
import { PageTitle } from "./PageTitle";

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

export default function SetPassword({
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
    <Form action={submit}>
      <PageTitle>{_(messages.title)}</PageTitle>
      {failure && <Banner tone="danger">{_(failures[failure])}</Banner>}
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
      <div>
        <Button type="submit" isDisabled={pending}>
          {_(messages.submit)}
        </Button>
      </div>
    </Form>
  );
}
