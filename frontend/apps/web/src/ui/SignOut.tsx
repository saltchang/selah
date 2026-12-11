import { useLingui } from "@lingui/react";
import type { signOut } from "@selah/core/application/identity";
import type { AppErrorKind } from "@selah/core/application/result";
import { useQueryClient } from "@tanstack/react-query";
import { useActionState } from "react";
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
  const [failure, submit, pending] = useActionState(
    async (): Promise<AppErrorKind | null> => {
      const result = await signOut();
      const sessionAlreadyEnded =
        !result.ok && result.error.kind === "unauthenticated";
      if (result.ok || sessionAlreadyEnded) {
        queryClient.clear();
        onSignedOut();
        return null;
      }
      return result.error.kind;
    },
    null,
  );

  return (
    <form action={submit}>
      {failure && <p role="alert">{_(errors[failure])}</p>}
      <button type="submit" disabled={pending}>
        {_(label)}
      </button>
    </form>
  );
}
