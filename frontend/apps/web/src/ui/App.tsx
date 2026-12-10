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
import { SignIn, type SignInAction } from "./SignIn";
import { SignOut, type SignOutAction } from "./SignOut";

export interface IdentityActions {
  readonly setPassword: SetPasswordAction;
  readonly signIn: SignInAction;
  readonly signOut: SignOutAction;
}

type View = "setPassword" | "passwordSet" | "signIn" | "musicWorks";

const isUnauthenticated = (error: Readonly<Error>) =>
  error instanceof LoadError && error.appError.kind === "unauthenticated";

export function App({
  listMusicWorks,
  identity,
  setupToken,
}: {
  readonly listMusicWorks: ListMusicWorks;
  readonly identity: IdentityActions;
  readonly setupToken: string | null;
}) {
  const [view, setView] = useState<View>(
    setupToken === null ? "musicWorks" : "setPassword",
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
          {(view === "signIn" || view === "passwordSet") && (
            <SignIn
              signIn={identity.signIn}
              passwordSet={view === "passwordSet"}
              onSignedIn={() => setView("musicWorks")}
            />
          )}
          {view === "musicWorks" && <MusicWorkList list={listMusicWorks} />}
        </main>
      </QueryClientProvider>
    </I18nProvider>
  );
}
