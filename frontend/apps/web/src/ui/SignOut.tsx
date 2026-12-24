import { useLingui } from "@lingui/react";
import { signedOut, type signOut } from "@selah/core/application/identity";
import type { AppErrorKind } from "@selah/core/application/result";
import { useQueryClient } from "@tanstack/react-query";
import { Banner } from "@selah/ui/Banner";
import { Button } from "@selah/ui/Button";
import { useState } from "react";
import { errors } from "./errors";

export type SignOutAction = ReturnType<typeof signOut>;

const label = /*i18n*/ { id: "identity.signOut", message: "Sign out" };

export function SignOut({
  signOut,
  onSignedOut,
}: {
  readonly signOut: SignOutAction;
  readonly onSignedOut: () => void;
}) {
  const { _ } = useLingui();
  const queryClient = useQueryClient();
  const [failure, setFailure] = useState<AppErrorKind | null>(null);
  const [pending, setPending] = useState(false);
  // The re-authentication dialog shows this button while a form action waits for the dialog. React shows no state of a
  // second action until the first one ends, so this form is no action.
  const leave = async () => {
    setPending(true);
    const result = await signOut();
    setPending(false);
    if (signedOut(result)) {
      queryClient.clear();
      onSignedOut();
      return;
    }
    setFailure(result.ok ? null : result.error.kind);
  };

  return (
    <form
      onSubmit={(event: Readonly<{ preventDefault: () => void }>) => {
        event.preventDefault();
        void leave();
      }}
      className="flex flex-wrap items-center justify-end gap-2"
    >
      {failure && <Banner tone="danger">{_(errors[failure])}</Banner>}
      <Button variant="ghost" type="submit" isDisabled={pending}>
        {_(label)}
      </Button>
    </form>
  );
}
