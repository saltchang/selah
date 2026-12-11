import { useState } from "react";
import { AppSignIn, type AuthorizeAppAction } from "./AppSignIn";
import { MusicWorkList, type ListMusicWorks } from "./MusicWorkList";
import { SetPassword, type SetPasswordAction } from "./SetPassword";
import { Shell } from "./Shell";
import { SignIn, type SignInAction } from "./SignIn";
import { SignOut, type SignOutAction } from "./SignOut";

export interface IdentityActions {
  readonly setPassword: SetPasswordAction;
  readonly signIn: SignInAction;
  readonly signOut: SignOutAction;
}

type View =
  "setPassword" | "passwordSet" | "signIn" | "musicWorks" | "appSignIn";

const viewAfterSignIn = (authorizeApp: AuthorizeAppAction | null): View =>
  authorizeApp === null ? "musicWorks" : "appSignIn";

export function App({
  listMusicWorks,
  identity,
  setupToken,
  authorizeApp,
}: {
  readonly listMusicWorks: ListMusicWorks;
  readonly identity: IdentityActions;
  readonly setupToken: string | null;
  /** Set when the Tauri App opened `/app-sign-in` to sign in. */
  readonly authorizeApp: AuthorizeAppAction | null;
}) {
  const [view, setView] = useState<View>(() =>
    setupToken === null ? viewAfterSignIn(authorizeApp) : "setPassword",
  );
  return (
    <Shell
      onUnauthenticated={() => setView("signIn")}
      actions={
        view === "musicWorks" ? (
          <SignOut
            signOut={identity.signOut}
            onSignedOut={() => setView("signIn")}
          />
        ) : null
      }
    >
      <>
        {view === "setPassword" && setupToken !== null && (
          <SetPassword
            setPassword={identity.setPassword}
            token={setupToken}
            onPasswordSet={() => setView("passwordSet")}
          />
        )}
        {(view === "signIn" || view === "passwordSet") && (
          <SignIn
            signIn={identity.signIn}
            passwordSet={view === "passwordSet"}
            onSignedIn={() => setView(viewAfterSignIn(authorizeApp))}
          />
        )}
        {view === "appSignIn" && authorizeApp !== null && (
          <AppSignIn
            authorizeApp={authorizeApp}
            onUnauthenticated={() => setView("signIn")}
          />
        )}
        {view === "musicWorks" && <MusicWorkList list={listMusicWorks} />}
      </>
    </Shell>
  );
}
