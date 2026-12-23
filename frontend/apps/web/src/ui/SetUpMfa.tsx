import { useLingui } from "@lingui/react";
import type { PasskeyGateway } from "@selah/core/application/passkey";
import type { TotpGateway } from "@selah/core/application/totp";
import { Button } from "@selah/ui/Button";
import { PageTitle } from "./PageTitle";
import { Passkeys } from "./Passkeys";
import { TotpSection } from "./Settings";

const messages = {
  title: /*i18n*/ { id: "identity.setUpMfa.title", message: "Set up MFA" },
  about: /*i18n*/ {
    id: "identity.setUpMfa.about",
    message:
      "Administrators and editors need MFA: they sign in with a passkey, or enter a TOTP code after another sign-in method. Set up one of the two to use selah.",
  },
  elsewhere: /*i18n*/ {
    id: "identity.setUpMfa.elsewhere",
    message: "I set up MFA in another window",
  },
};

/** The only screen of an administrator or editor who must have MFA and has none. */
export default function SetUpMfa({
  totp,
  passkeys,
  onDone,
}: {
  readonly totp: TotpGateway;
  readonly passkeys: PasskeyGateway;
  /** The member has MFA now, or says so. */
  readonly onDone: () => void;
}) {
  const { _ } = useLingui();
  const { register } = passkeys;
  const registering =
    register &&
    (async (name: string) => {
      const result = await register(name);
      if (result.ok) onDone();
      return result;
    });
  return (
    <>
      <PageTitle>{_(messages.title)}</PageTitle>
      <p className="font-sans text-fs-md text-ink">{_(messages.about)}</p>
      <Passkeys passkeys={{ ...passkeys, register: registering }} />
      <TotpSection totp={totp} onCodesSaved={onDone} />
      <div>
        <Button variant="ghost" onPress={onDone}>
          {_(messages.elsewhere)}
        </Button>
      </div>
    </>
  );
}
