import type { AppSignInRequest } from "@selah/core/application/identity";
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
}

type View =
  | "setPassword"
  | "signInWithLink"
  | { readonly signIn: SignInNotice }
  | "musicWorks"
  | "appSignIn";

const viewAfterSignIn = (appSignIn: AppSignInRequest | null): View =>
  appSignIn === null ? "musicWorks" : "appSignIn";

const firstView = (
  setupToken: string | null,
  signInLinkToken: string | null,
  signInFailed: boolean,
  appSignIn: AppSignInRequest | null,
): View => {
  if (setupToken !== null) return "setPassword";
  if (signInLinkToken !== null) return "signInWithLink";
  return signInFailed
    ? { signIn: "providerFailed" }
    : viewAfterSignIn(appSignIn);
};

export function App({
  library,
  identity,
  setupToken,
  signInLinkToken,
  signInFailed,
  appSignIn: arrivedAppSignIn,
  authorizeApp,
}: {
  readonly library: LibraryActions;
  readonly identity: IdentityActions;
  readonly setupToken: string | null;
  readonly signInLinkToken: string | null;
  readonly signInFailed: boolean;
  /** Set when the Tauri App opened `/app-sign-in` to sign in. */
  readonly appSignIn: AppSignInRequest | null;
  readonly authorizeApp: AuthorizeAppAction;
}) {
  const [appSignIn, setAppSignIn] = useState(arrivedAppSignIn);
  const [view, setView] = useState<View>(() =>
    firstView(setupToken, signInLinkToken, signInFailed, appSignIn),
  );
  const showSignIn = () => {
    setView({ signIn: null });
  };
  const signedIn = (carried: AppSignInRequest | null = null) => {
    const request = carried ?? appSignIn;
    setAppSignIn(request);
    setView(viewAfterSignIn(request));
  };

  return (
    <Shell
      onUnauthenticated={showSignIn}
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
            appSignIn={appSignIn}
            onSignedIn={signedIn}
          />
        )}
        {view === "appSignIn" && appSignIn !== null && (
          <AppSignIn
            authorizeApp={authorizeApp}
            request={appSignIn}
            onUnauthenticated={showSignIn}
          />
        )}
        {view === "musicWorks" && <MusicWorkList library={library} />}
      </>
    </Shell>
  );
}
