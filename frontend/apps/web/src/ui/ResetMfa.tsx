import { useLingui } from "@lingui/react";
import type { MemberAdministration } from "@selah/core/application/member";
import type { AppErrorKind } from "@selah/core/application/result";
import type { Member } from "@selah/core/domain/member";
import { AlertDialog } from "@selah/ui/AlertDialog";
import { Banner } from "@selah/ui/Banner";
import { Button } from "@selah/ui/Button";
import { DialogTrigger } from "@selah/ui/Dialog";
import { showToast } from "@selah/ui/Toast";
import { useState, type ReactElement } from "react";
import { errors } from "./errors";
import { useOnline } from "./useOnline";

const messages = {
  reset: /*i18n*/ { id: "admin.members.resetMfa", message: "Reset MFA" },
  title: /*i18n*/ {
    id: "admin.members.resetMfa.title",
    message: "Reset the MFA of “{name}”?",
  },
  body: /*i18n*/ {
    id: "admin.members.resetMfa.body",
    message:
      "First make sure that this member asked for it. selah removes their TOTP, recovery codes and passkeys, and signs them out on every device. They then sign in another way and set up MFA again.",
  },
  cancel: /*i18n*/ { id: "common.cancel", message: "Cancel" },
  running: /*i18n*/ {
    id: "admin.members.resetMfa.running",
    message: "Resetting the MFA of “{name}”…",
  },
  done: /*i18n*/ {
    id: "admin.members.resetMfa.done",
    message: "The MFA of “{name}” was reset.",
  },
};

const nameOf = ({ displayName, email, id }: Member): string =>
  displayName ?? email ?? id;

type State =
  | Readonly<{ step: "running"; name: string }>
  | Readonly<{ step: "failed"; kind: AppErrorKind }>;

/** Resets the MFA of a member. `status` shows that it runs or why it failed. */
export function useMfaReset(
  resetMfa: MemberAdministration["resetMfa"],
  onSettled: () => void,
): Readonly<{
  reset: (member: Member) => void;
  status: ReactElement | null;
}> {
  const { _ } = useLingui();
  const [state, setState] = useState<State | null>(null);

  const run = async (member: Member): Promise<void> => {
    const values = { name: nameOf(member) };
    setState({ step: "running", ...values });
    const result = await resetMfa(member.id);
    setState(result.ok ? null : { step: "failed", kind: result.error.kind });
    if (result.ok)
      showToast({ title: _({ ...messages.done, values }) }, { timeout: 8000 });
    onSettled();
  };

  return {
    reset: (member) => void run(member),
    status: state && (
      <Banner tone={state.step === "failed" ? "danger" : "info"}>
        {state.step === "failed"
          ? _(errors[state.kind])
          : _({ ...messages.running, values: { name: state.name } })}
      </Banner>
    ),
  };
}

export function ResetMfa({
  member,
  onReset,
}: Readonly<{ member: Member; onReset: (member: Member) => void }>) {
  const { _ } = useLingui();
  const isOnline = useOnline();
  return (
    <DialogTrigger>
      <Button variant="chip" isDisabled={!isOnline}>
        <span className="whitespace-nowrap">{_(messages.reset)}</span>
      </Button>
      <AlertDialog
        title={_({ ...messages.title, values: { name: nameOf(member) } })}
        actionLabel={_(messages.reset)}
        cancelLabel={_(messages.cancel)}
        variant="danger"
        onAction={() => onReset(member)}
      >
        {_(messages.body)}
      </AlertDialog>
    </DialogTrigger>
  );
}
