import { useLingui } from "@lingui/react";
import { signedOut, type signOut } from "@selah/core/application/identity";
import type { AppErrorKind } from "@selah/core/application/result";
import { useQueryClient } from "@tanstack/react-query";
import { Banner } from "@selah/ui/Banner";
import { Button } from "@selah/ui/Button";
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
      if (signedOut(result)) {
        queryClient.clear();
        onSignedOut();
        return null;
      }
      return result.ok ? null : result.error.kind;
    },
    null,
  );

  return (
    <form
      action={submit}
      className="flex flex-wrap items-center justify-end gap-2"
    >
      {failure && <Banner tone="danger">{_(errors[failure])}</Banner>}
      <Button variant="ghost" type="submit" isDisabled={pending}>
        {_(label)}
      </Button>
    </form>
  );
}
