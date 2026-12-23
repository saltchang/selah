import { useLingui } from "@lingui/react";
import type { finishSignIn } from "@selah/core/application/identity";
import { Button } from "@selah/ui/Button";
import { useEffect, useState } from "react";
import { CodeForm, codesLeftMessage } from "./CodeForm";
import { endsSession } from "./errors";
import { focusHeading } from "./focusHeading";
import { PageTitle } from "./PageTitle";

export type FinishSignInAction = ReturnType<typeof finishSignIn>;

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
  back: /*i18n*/ {
    id: "identity.totp.back",
    message: "Back to sign in",
  },
  usedTitle: /*i18n*/ {
    id: "identity.totp.recoveryCodeUsed.title",
    message: "You are signed in",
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
export default function TotpStep({
  finishSignIn,
  onSignedIn,
  onExpired,
  onBack,
}: {
  readonly finishSignIn: FinishSignInAction;
  readonly onSignedIn: () => void;
  /** The server no longer waits for the code, so the member starts the sign-in again. */
  readonly onExpired: () => void;
  readonly onBack: () => void;
}) {
  const { _ } = useLingui();
  const [codesLeft, setCodesLeft] = useState<number | null>(null);
  // Each part of this step replaces another screen at the same path, so the route change moves no focus.
  useEffect(() => {
    focusHeading();
  }, [codesLeft]);

  if (codesLeft !== null)
    return (
      <section className="flex flex-col gap-6 font-sans text-fs-md text-ink">
        <PageTitle>{_(messages.usedTitle)}</PageTitle>
        <output className="font-semibold">
          {_({ ...codesLeftMessage, values: { count: codesLeft } })}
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
        verify={finishSignIn}
        onVerified={(left, usedRecoveryCode) => {
          if (usedRecoveryCode) setCodesLeft(left);
          else onSignedIn();
        }}
        onFailed={(kind) => {
          if (endsSession(kind)) onExpired();
        }}
      >
        <Button variant="ghost" onPress={onBack}>
          {_(messages.back)}
        </Button>
      </CodeForm>
    </section>
  );
}
