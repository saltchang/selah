import { useLingui } from "@lingui/react";
import type { MemberAdministration } from "@selah/core/application/member";
import type { AppErrorKind } from "@selah/core/application/result";
import { roles } from "@selah/core/domain/role";
import { Banner } from "@selah/ui/Banner";
import { Button } from "@selah/ui/Button";
import { Dialog, DialogTrigger } from "@selah/ui/Dialog";
import { Form } from "@selah/ui/Form";
import { Option } from "@selah/ui/Option";
import { Select } from "@selah/ui/Select";
import { TextField } from "@selah/ui/TextField";
import { useActionState, useState } from "react";
import { errors, type Message } from "./errors";
import { textOf } from "./form";
import { roleHints, roleNames } from "./roles";

const messages = {
  open: /*i18n*/ { id: "admin.invite.open", message: "Invite a member" },
  title: /*i18n*/ { id: "admin.invite.title", message: "Send an invitation" },
  hint: /*i18n*/ {
    id: "admin.invite.hint",
    message: "The link in the mail works once, for 7 days.",
  },
  email: /*i18n*/ { id: "identity.email", message: "Email" },
  role: /*i18n*/ { id: "admin.members.role", message: "Role" },
  cancel: /*i18n*/ { id: "common.cancel", message: "Cancel" },
  submit: /*i18n*/ { id: "admin.invite.submit", message: "Send invitation" },
  invalidEmail: /*i18n*/ {
    id: "identity.signIn.invalidEmail",
    message: "Enter a valid email.",
  },
  isMember: /*i18n*/ {
    id: "admin.invite.isMember",
    message: "A member already has this email.",
  },
};

const failures: Record<AppErrorKind, Message> = {
  ...errors,
  alreadyExists: messages.isMember,
  invalid: messages.invalidEmail,
};

interface Attempt {
  readonly email: string;
  readonly role: string;
  readonly failure: AppErrorKind | null;
}

const noAttempt: Attempt = { email: "", role: "viewer", failure: null };

interface InviteProps {
  readonly invite: MemberAdministration["invite"];
  readonly onInvited: () => void;
}

function InviteForm({ invite, onInvited }: InviteProps) {
  const { _ } = useLingui();
  // The dialog has a new form each time it opens, so a retry after a lost response creates no second invitation.
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [attempt, submit, pending] = useActionState(
    async (_previous: Attempt, form: Readonly<FormData>): Promise<Attempt> => {
      const email = textOf(form, "email");
      const role = roles.find((role) => role === textOf(form, "role"));
      if (role === undefined) return { email, role: "", failure: "invalid" };
      const result = await invite({ email, role }, idempotencyKey);
      if (result.ok) onInvited();
      return { email, role, failure: result.ok ? null : result.error.kind };
    },
    noAttempt,
  );

  return (
    <Form action={submit}>
      {attempt.failure && (
        <Banner tone="danger">{_(failures[attempt.failure])}</Banner>
      )}
      <p className="font-sans text-fs-xs text-ink-soft">{_(messages.hint)}</p>
      <TextField
        label={_(messages.email)}
        name="email"
        type="email"
        autoComplete="off"
        spellCheck="false"
        defaultValue={attempt.email}
        isRequired
      />
      <Select
        label={_(messages.role)}
        name="role"
        defaultValue={attempt.role}
        isRequired
      >
        {roles.map((role) => (
          <Option key={role} id={role} description={_(roleHints[role])}>
            {_(roleNames[role])}
          </Option>
        ))}
      </Select>
      <div className="flex flex-wrap justify-end gap-3">
        <Button variant="ghost" slot="close">
          {_(messages.cancel)}
        </Button>
        <Button type="submit" isDisabled={pending}>
          {_(messages.submit)}
        </Button>
      </div>
    </Form>
  );
}

/** The button that opens the dialog to invite a member. */
export function InviteMember({ invite, onInvited }: InviteProps) {
  const { _ } = useLingui();
  const [isOpen, setOpen] = useState(false);
  return (
    <DialogTrigger isOpen={isOpen} onOpenChange={setOpen}>
      <Button>{_(messages.open)}</Button>
      <Dialog title={_(messages.title)} size="lg">
        <InviteForm
          invite={invite}
          onInvited={() => {
            setOpen(false);
            onInvited();
          }}
        />
      </Dialog>
    </DialogTrigger>
  );
}
