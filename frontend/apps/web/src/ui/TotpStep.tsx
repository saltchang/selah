import { useLingui } from "@lingui/react";
import type { Result } from "@selah/core/application/result";
import { Button } from "@selah/ui/Button";
import { useState } from "react";
import { CodeForm } from "./CodeForm";
import { endsSession } from "./errors";
import { PageTitle } from "./PageTitle";

/** Finishes the sign-in and returns the number of recovery codes that are left. */
export type VerifyTotpAction = (code: string) => Promise<Result<number>>;

const messages = {
  title: /*i18n*/ { id: "identity.totp.title", message: "Enter your code" },
  body: /*i18n*/ {
    id: "identity.totp.body",
    message: "Your account uses TOTP, so the sign-in needs one more step.",
  },
  submit: /*i18n*/ {
    id: "identity.totp.submit",
    message: "Finish signing in",
  },
  usedTitle: /*i18n*/ {
    id: "identity.totp.recoveryCodeUsed.title",
    message: "You are signed in",
  },
  left: /*i18n*/ {
    id: "totp.recoveryCodesLeft",
    message: "Recovery codes left: {count}",
  },
  usedBody: /*i18n*/ {
    id: "identity.totp.recoveryCodeUsed.body",
    message:
      "The recovery code you entered no longer works. If you lost your authenticator App, disable TOTP in your personal settings with another recovery code, then enable it again.",
  },
  continue: /*i18n*/ {
    id: "identity.totp.continue",
    message: "Continue to selah",
  },
};

/** The step of the sign-in page that follows the first factor of a member who enabled TOTP. */
export function TotpStep({
  verifyTotp,
  onSignedIn,
  onExpired,
}: {
  readonly verifyTotp: VerifyTotpAction;
  readonly onSignedIn: () => void;
  /** The server no longer waits for the code, so the member starts the sign-in again. */
  readonly onExpired: () => void;
}) {
  const { _ } = useLingui();
  const [codesLeft, setCodesLeft] = useState<number | null>(null);

  if (codesLeft !== null)
    return (
      <section className="flex flex-col gap-6 font-sans text-fs-md text-ink">
        <PageTitle>{_(messages.usedTitle)}</PageTitle>
        <output className="font-semibold">
          {_({ ...messages.left, values: { count: codesLeft } })}
        </output>
        <p>{_(messages.usedBody)}</p>
        <div>
          <Button onPress={onSignedIn}>{_(messages.continue)}</Button>
        </div>
      </section>
    );
  return (
    <section className="flex flex-col gap-6">
      <PageTitle>{_(messages.title)}</PageTitle>
      <p className="font-sans text-fs-md text-ink">{_(messages.body)}</p>
      <CodeForm
        submitLabel={_(messages.submit)}
        verify={verifyTotp}
        onVerified={(left, isRecovery) => {
          if (isRecovery) setCodesLeft(left);
          else onSignedIn();
        }}
        onFailed={(kind) => {
          if (endsSession(kind)) onExpired();
        }}
      />
    </section>
  );
}
