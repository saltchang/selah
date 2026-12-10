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
import {
  SignIn,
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
  readonly signInMethods: SignInMethodsAction;
  readonly requestSignInLink: RequestSignInLinkAction;
  readonly signInWithLink: SignInWithLinkAction;
}

type View =
  | "setPassword"
  | "signInWithLink"
  | { readonly signIn: SignInNotice }
  | "musicWorks";

const firstView = (
  setupToken: string | null,
  signInLinkToken: string | null,
): View => {
  if (setupToken !== null) return "setPassword";
  if (signInLinkToken !== null) return "signInWithLink";
  return "musicWorks";
};

const isUnauthenticated = (error: Readonly<Error>) =>
  error instanceof LoadError && error.appError.kind === "unauthenticated";

export function App({
  listMusicWorks,
  identity,
  setupToken,
  signInLinkToken,
}: {
  readonly listMusicWorks: ListMusicWorks;
  readonly identity: IdentityActions;
  readonly setupToken: string | null;
  readonly signInLinkToken: string | null;
}) {
  const [view, setView] = useState<View>(() =>
    firstView(setupToken, signInLinkToken),
  );
  // The list shows a retry button, so a failed request is not retried behind the member's back.
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { retry: false } },
        queryCache: new QueryCache({
          onError: (error: Readonly<Error>) => {
            if (isUnauthenticated(error)) setView({ signIn: null });
          },
        }),
      }),
  );
  const forgetWhatTheMemberLoaded = () => {
    queryClient.clear();
  };
  const showSignIn = () => {
    forgetWhatTheMemberLoaded();
    setView({ signIn: null });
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
              onPasswordSet={() => setView({ signIn: "passwordSet" })}
            />
          )}
          {view === "signInWithLink" && signInLinkToken !== null && (
            <SignInWithLink
              signInWithLink={identity.signInWithLink}
              token={signInLinkToken}
              onSignedIn={() => setView("musicWorks")}
              onUnusable={() => setView({ signIn: "linkUnusable" })}
            />
          )}
          {typeof view === "object" && (
            <SignIn
              signIn={identity.signIn}
              signInMethods={identity.signInMethods}
              requestSignInLink={identity.requestSignInLink}
              notice={view.signIn}
              onSignedIn={() => setView("musicWorks")}
            />
          )}
          {view === "musicWorks" && <MusicWorkList list={listMusicWorks} />}
        </main>
      </QueryClientProvider>
    </I18nProvider>
  );
}
