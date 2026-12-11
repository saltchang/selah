import { I18nProvider } from "@lingui/react";
import { i18n } from "@selah/i18n";
import {
  QueryCache,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import { useState } from "react";
import { LoadError } from "./errors";
import { LocalePicker } from "./LocalePicker";
import { MusicWorkList, type ListMusicWorks } from "./MusicWorkList";
import { SetPassword, type SetPasswordAction } from "./SetPassword";
import { SignIn, type ListSignInProviders, type SignInAction } from "./SignIn";
import { SignOut, type SignOutAction } from "./SignOut";

export interface IdentityActions {
  readonly setPassword: SetPasswordAction;
  readonly signIn: SignInAction;
  readonly signOut: SignOutAction;
  readonly listSignInProviders: ListSignInProviders;
}

type View =
  "setPassword" | "passwordSet" | "signIn" | "providerFailed" | "musicWorks";

const firstView = (setupToken: string | null, signInFailed: boolean): View => {
  if (setupToken !== null) return "setPassword";
  return signInFailed ? "providerFailed" : "musicWorks";
};

const isUnauthenticated = (error: Readonly<Error>) =>
  error instanceof LoadError && error.appError.kind === "unauthenticated";

export function App({
  listMusicWorks,
  identity,
  setupToken,
  signInFailed = false,
}: {
  readonly listMusicWorks: ListMusicWorks;
  readonly identity: IdentityActions;
  readonly setupToken: string | null;
  readonly signInFailed?: boolean;
}) {
  const [view, setView] = useState<View>(() =>
    firstView(setupToken, signInFailed),
  );
  // The list shows a retry button, so a failed request is not retried behind the member's back.
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { retry: false } },
        queryCache: new QueryCache({
          onError: (error: Readonly<Error>) => {
            if (isUnauthenticated(error)) setView("signIn");
          },
        }),
      }),
  );
  const forgetWhatTheMemberLoaded = () => {
    queryClient.clear();
  };
  const showSignIn = () => {
    forgetWhatTheMemberLoaded();
    setView("signIn");
  };

  return (
    <I18nProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <header>
          <p>selah</p>
          <LocalePicker />
          {view === "musicWorks" && (
            <SignOut signOut={identity.signOut} onSignedOut={showSignIn} />
          )}
        </header>
        <main>
          {view === "setPassword" && setupToken !== null && (
            <SetPassword
              setPassword={identity.setPassword}
              token={setupToken}
              onPasswordSet={() => setView("passwordSet")}
            />
          )}
          {(view === "signIn" ||
            view === "passwordSet" ||
            view === "providerFailed") && (
            <SignIn
              signIn={identity.signIn}
              listProviders={identity.listSignInProviders}
              passwordSet={view === "passwordSet"}
              providerFailed={view === "providerFailed"}
              onSignedIn={() => setView("musicWorks")}
            />
          )}
          {view === "musicWorks" && <MusicWorkList list={listMusicWorks} />}
        </main>
      </QueryClientProvider>
    </I18nProvider>
  );
}
