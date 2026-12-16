import type {
  ListSignInProviders,
  RequestSignInLinkAction,
  SignInAction,
  SignInMethodsAction,
} from "./SignIn";
import type { AuthorizeAppAction } from "./AppSignIn";
import type { LibraryActions } from "./MusicWorkList";
import { Routes, WebSignIn } from "./routes";
import type { SetPasswordAction } from "./SetPassword";
import type { SignInWithLinkAction } from "./SignInWithLink";
import type { SignOutAction } from "./SignOut";

export interface IdentityActions {
  readonly setPassword: SetPasswordAction;
  readonly signIn: SignInAction;
  readonly signOut: SignOutAction;
  readonly listSignInProviders: ListSignInProviders;
  readonly signInMethods: SignInMethodsAction;
  readonly requestSignInLink: RequestSignInLinkAction;
  readonly signInWithLink: SignInWithLinkAction;
}

/** The web client: the shared routes, with the web sign-in page and the pages that a link opens. */
export function App({
  library,
  identity,
  setupToken,
  signInLinkToken,
  authorizeApp,
}: {
  readonly library: LibraryActions;
  readonly identity: IdentityActions;
  /** The token of the setup link that opened the web client. */
  readonly setupToken: string | null;
  readonly signInLinkToken: string | null;
  readonly authorizeApp: AuthorizeAppAction;
}) {
  return (
    <Routes
      client={{
        library,
        signOut: identity.signOut,
        SignInScreen: WebSignIn,
        guest: false,
        web: { identity, setupToken, signInLinkToken, authorizeApp },
      }}
    />
  );
}
