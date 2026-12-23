import { useLingui } from "@lingui/react";
import { Link } from "@selah/ui/Link";
import { SignOut, type SignOutAction } from "./SignOut";

const links = {
  "/settings": /*i18n*/ { id: "settings.title", message: "Personal settings" },
  "/": /*i18n*/ { id: "route.notFound.home", message: "Go to the home page" },
};

/** The controls of the top bar on a member's screen: the link to the other screen, and the sign-out button. */
export function MemberActions({
  linkTo,
  signOut,
  onSignedOut,
}: {
  readonly linkTo: keyof typeof links;
  readonly signOut: SignOutAction;
  readonly onSignedOut: () => void;
}) {
  const { _ } = useLingui();
  return (
    <>
      <Link variant="plain" href={linkTo}>
        {_(links[linkTo])}
      </Link>
      <SignOut signOut={signOut} onSignedOut={onSignedOut} />
    </>
  );
}
