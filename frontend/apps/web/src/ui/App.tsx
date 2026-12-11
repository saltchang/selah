import { useState } from "react";
import { AppSignIn, type AuthorizeAppAction } from "./AppSignIn";
import { MusicWorkList, type LibraryActions } from "./MusicWorkList";
import { SetPassword, type SetPasswordAction } from "./SetPassword";
import { Shell } from "./Shell";
import {
  SignIn,
  type ListSignInProviders,
  type RequestSignInLinkAction,
  type SignInAction,
  type SignInMethodsAction,
  type SignInNotice,
} from "./SignIn";
import { SignInWithLink, type SignInWithLinkAction } from "./SignInWithLink";
import { SignOut, type SignOutAction } from "./SignOut";

export interface IdentityActions {
  readonly setPassword: SetPasswordAction;
  readonly signIn: SignInAction;
  readonly signOut: SignOutAction;
  readonly listSignInProviders: ListSignInProviders;
  readonly signInMethods: SignInMethodsAction;
  readonly requestSignInLink: RequestSignInLinkAction;
  readonly signInWithLink: SignInWithLinkAction;
  /** Deletes the device's offline storage. */
  readonly forgetDevice: () => Promise<unknown>;
}

type View =
  | "setPassword"
  | "signInWithLink"
  | { readonly signIn: SignInNotice }
  | "musicWorks"
  | "appSignIn";

const viewAfterSignIn = (authorizeApp: AuthorizeAppAction | null): View =>
  authorizeApp === null ? "musicWorks" : "appSignIn";

const firstView = (
  setupToken: string | null,
  signInLinkToken: string | null,
  signInFailed: boolean,
  authorizeApp: AuthorizeAppAction | null,
): View => {
  if (setupToken !== null) return "setPassword";
  if (signInLinkToken !== null) return "signInWithLink";
  return signInFailed
    ? { signIn: "providerFailed" }
    : viewAfterSignIn(authorizeApp);
};

export function App({
  library,
  identity,
  setupToken,
  signInLinkToken,
  signInFailed,
  authorizeApp,
}: {
  readonly library: LibraryActions;
  readonly identity: IdentityActions;
  readonly setupToken: string | null;
  readonly signInLinkToken: string | null;
  readonly signInFailed: boolean;
  /** Set when the Tauri App opened `/app-sign-in` to sign in. */
  readonly authorizeApp: AuthorizeAppAction | null;
}) {
  const [view, setView] = useState<View>(() =>
    firstView(setupToken, signInLinkToken, signInFailed, authorizeApp),
  );
  const showSignIn = () => {
    setView({ signIn: null });
  };
  const signedIn = () => {
    setView(viewAfterSignIn(authorizeApp));
  };

  return (
    <Shell
      onUnauthenticated={showSignIn}
      forgetDevice={identity.forgetDevice}
      actions={
        view === "musicWorks" ? (
          <SignOut signOut={identity.signOut} onSignedOut={showSignIn} />
        ) : null
      }
    >
      <>
        {view === "setPassword" && setupToken !== null && (
          <SetPassword
            setPassword={identity.setPassword}
            token={setupToken}
            onPasswordSet={() => setView({ signIn: "passwordSet" })}
          />
        )}
        {view === "signInWithLink" && signInLinkToken !== null && (
          <SignInWithLink
            signInWithLink={identity.signInWithLink}
            token={signInLinkToken}
            onSignedIn={signedIn}
            onUnusable={() => setView({ signIn: "linkUnusable" })}
          />
        )}
        {typeof view === "object" && (
          <SignIn
            signIn={identity.signIn}
            listProviders={identity.listSignInProviders}
            signInMethods={identity.signInMethods}
            requestSignInLink={identity.requestSignInLink}
            notice={view.signIn}
            onSignedIn={signedIn}
          />
        )}
        {view === "appSignIn" && authorizeApp !== null && (
          <AppSignIn
            authorizeApp={authorizeApp}
            onUnauthenticated={showSignIn}
          />
        )}
        {view === "musicWorks" && <MusicWorkList library={library} />}
      </>
    </Shell>
  );
}
