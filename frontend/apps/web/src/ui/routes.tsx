import { useLingui } from "@lingui/react";
import type { AppSignInRequest } from "@selah/core/application/identity";
import { Link } from "@selah/ui/Link";
import {
  createRootRouteWithContext,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
  useMatch,
  useLocation,
  useNavigate,
  useRouter,
} from "@tanstack/react-router";
import {
  createContext,
  use,
  useEffect,
  useState,
  type ReactElement,
} from "react";
import { RouterProvider as DesignSystemRouter } from "react-aria-components";
import * as v from "valibot";
import type { IdentityActions } from "./App";
import { AppSignIn, type AuthorizeAppAction } from "./AppSignIn";
import { MusicWorkList, type LibraryActions } from "./MusicWorkList";
import { SetPassword } from "./SetPassword";
import { Shell } from "./Shell";
import { SignIn, type SignInNotice } from "./SignIn";
import { SignInWithLink } from "./SignInWithLink";
import { SignOut, type SignOutAction } from "./SignOut";

export interface SignInScreenProps {
  readonly notice: SignInNotice;
  readonly onSignedIn: () => void;
}

/** The pages that only the web client has, with what the link that opened the web client carried. */
export interface WebPages {
  readonly identity: IdentityActions;
  readonly setupToken: string | null;
  readonly signInLinkToken: string | null;
  readonly authorizeApp: AuthorizeAppAction;
}

/** What a client gives the shared routes. */
export interface Client {
  readonly library: LibraryActions;
  readonly signOut: SignOutAction;
  /** The client's sign-in screen, which a member's URL shows while no member is signed in. */
  readonly SignInScreen: (props: SignInScreenProps) => ReactElement;
  /** True when the client knows at start that no member is signed in. Otherwise the first unauthenticated response shows the sign-in screen. */
  readonly guest: boolean;
  /** Null in the Tauri App, which shows the not-found page at the URLs of these pages. */
  readonly web: WebPages | null;
}

interface Session {
  /** Null while the client shows a member's screens. */
  readonly signIn: { readonly notice: SignInNotice } | null;
  readonly showSignIn: (notice: SignInNotice) => void;
  readonly signedIn: () => void;
}

const SessionContext = createContext<Session | null>(null);

const useSession = (): Session => {
  const session = use(SessionContext);
  if (session === null) throw new Error("useSession outside the root route");
  return session;
};

const messages = {
  notFoundTitle: /*i18n*/ {
    id: "route.notFound.title",
    message: "Page not found",
  },
  notFoundBody: /*i18n*/ {
    id: "route.notFound.body",
    message: "This URL has no page, or you cannot open it.",
  },
  home: /*i18n*/ { id: "route.notFound.home", message: "Go to the home page" },
};

// Moves the focus to the new screen's heading after a navigation, so a screen reader reads where the member is.
function FocusOnNavigation() {
  const router = useRouter();
  useEffect(() => {
    let opened = false;
    return router.subscribe("onResolved", () => {
      if (!opened) {
        opened = true;
        return;
      }
      const heading = document.querySelector<HTMLElement>("main h1");
      if (heading === null) return;
      heading.tabIndex = -1;
      heading.focus();
    });
  }, [router]);
  return null;
}

function Root() {
  const { signOut, guest } = rootRoute.useRouteContext();
  const router = useRouter();
  const [signIn, setSignIn] = useState<Session["signIn"]>(
    guest ? { notice: null } : null,
  );
  const session: Session = {
    signIn,
    showSignIn: (notice) => setSignIn({ notice }),
    signedIn: () => setSignIn(null),
  };
  const home = useMatch({ from: homeRoute.id, shouldThrow: false });

  return (
    <SessionContext value={session}>
      <DesignSystemRouter
        navigate={(to) => void router.navigate({ to })}
        useHref={(to) => router.buildLocation({ to }).href}
      >
        <Shell
          onUnauthenticated={() => session.showSignIn(null)}
          actions={
            home !== undefined && signIn === null ? (
              <SignOut
                signOut={signOut}
                onSignedOut={() => session.showSignIn(null)}
              />
            ) : null
          }
        >
          <>
            <Outlet />
            <FocusOnNavigation />
          </>
        </Shell>
      </DesignSystemRouter>
    </SessionContext>
  );
}

function NotFound() {
  const { _ } = useLingui();
  return (
    <section>
      <h1>{_(messages.notFoundTitle)}</h1>
      <p>{_(messages.notFoundBody)}</p>
      <p>
        <Link href="/">{_(messages.home)}</Link>
      </p>
    </section>
  );
}

const rootRoute = createRootRouteWithContext<Client>()({
  component: Root,
  notFoundComponent: NotFound,
});

// The routes under it need a signed-in member. Without one, it shows the sign-in screen at the same URL,
// so the screen of the URL comes back after the sign-in.
const memberRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: "member",
  component: function Member() {
    const { SignInScreen } = memberRoute.useRouteContext();
    const { signIn, signedIn } = useSession();
    return signIn === null ? (
      <Outlet />
    ) : (
      <SignInScreen notice={signIn.notice} onSignedIn={signedIn} />
    );
  },
});

const homeRoute = createRoute({
  getParentRoute: () => memberRoute,
  path: "/",
  component: function Home() {
    return <MusicWorkList library={homeRoute.useRouteContext().library} />;
  },
});

// Replaces a URL that misses what its page needs, such as a used token, with the home page.
function GoHome() {
  const navigate = useNavigate();
  useEffect(() => {
    void navigate({ to: "/", replace: true });
  }, [navigate]);
  return null;
}

// The Tauri App has none of the web pages, so it shows the not-found page at their URLs.
const webOnly = (
  Page: (props: { readonly web: WebPages }) => ReactElement,
): (() => ReactElement) =>
  function WebOnly() {
    const { web } = rootRoute.useRouteContext();
    return web === null ? <NotFound /> : <Page web={web} />;
  };

const appSignInFragment = v.object({
  code_challenge: v.pipe(v.string(), v.nonEmpty()),
  state: v.pipe(v.string(), v.nonEmpty()),
});

/** The request in the fragment of `/app-sign-in`, which the Tauri App or the server's redirect after a sign-in writes. */
const appSignInRequestOf = (hash: string): AppSignInRequest | null => {
  const fragment = v.safeParse(
    appSignInFragment,
    Object.fromEntries(new URLSearchParams(hash)),
  );
  return fragment.success
    ? {
        codeChallenge: fragment.output.code_challenge,
        state: fragment.output.state,
      }
    : null;
};

const appSignInRoute = createRoute({
  getParentRoute: () => memberRoute,
  path: "/app-sign-in",
  component: webOnly(function AllowApp({ web: { authorizeApp } }) {
    const request = appSignInRequestOf(useLocation().hash);
    const { showSignIn } = useSession();
    return request === null ? (
      <GoHome />
    ) : (
      <AppSignIn
        authorizeApp={authorizeApp}
        request={request}
        onUnauthenticated={() => showSignIn(null)}
      />
    );
  }),
});

/** The web client's sign-in page. On `/app-sign-in`, a sign-in with Google or with a link carries the App sign-in request. */
export function WebSignIn({ notice, onSignedIn }: SignInScreenProps) {
  const { web } = rootRoute.useRouteContext();
  const { hash } = useLocation();
  const onAppSignIn =
    useMatch({ from: appSignInRoute.id, shouldThrow: false }) !== undefined;
  if (web === null) return <NotFound />;
  const { identity } = web;
  return (
    <SignIn
      signIn={identity.signIn}
      listProviders={identity.listSignInProviders}
      signInMethods={identity.signInMethods}
      requestSignInLink={identity.requestSignInLink}
      notice={notice}
      appSignIn={onAppSignIn ? appSignInRequestOf(hash) : null}
      onSignedIn={onSignedIn}
    />
  );
}

const setupPasswordRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/setup-password",
  component: webOnly(function SetupPassword({ web: { setupToken, identity } }) {
    const { showSignIn } = useSession();
    const navigate = useNavigate();
    return setupToken === null ? (
      <GoHome />
    ) : (
      <SetPassword
        setPassword={identity.setPassword}
        token={setupToken}
        onPasswordSet={() => {
          showSignIn("passwordSet");
          void navigate({ to: "/", replace: true });
        }}
      />
    );
  }),
});

const signInLinkRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/sign-in-link",
  component: webOnly(function SignInLink({
    web: { signInLinkToken, identity },
  }) {
    const { showSignIn, signedIn } = useSession();
    const navigate = useNavigate();
    return signInLinkToken === null ? (
      <GoHome />
    ) : (
      <SignInWithLink
        signInWithLink={identity.signInWithLink}
        token={signInLinkToken}
        onSignedIn={(app) => {
          signedIn();
          void navigate(
            app === null
              ? { to: "/", replace: true }
              : {
                  to: "/app-sign-in",
                  hash: new URLSearchParams({
                    code_challenge: app.codeChallenge,
                    state: app.state,
                  }).toString(),
                  replace: true,
                },
          );
        }}
        onUnusable={() => {
          showSignIn("linkUnusable");
          void navigate({ to: "/", replace: true });
        }}
      />
    );
  }),
});

const signInFailedRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/sign-in-failed",
  component: webOnly(function SignInFailed() {
    const { SignInScreen } = signInFailedRoute.useRouteContext();
    const { signedIn } = useSession();
    const navigate = useNavigate();
    return (
      <SignInScreen
        notice="providerFailed"
        onSignedIn={() => {
          signedIn();
          void navigate({ to: "/", replace: true });
        }}
      />
    );
  }),
});

const routeTree = rootRoute.addChildren([
  memberRoute.addChildren([homeRoute, appSignInRoute]),
  setupPasswordRoute,
  signInLinkRoute,
  signInFailedRoute,
]);

const createClientRouter = (client: Client) =>
  createRouter({ routeTree, context: client, scrollRestoration: true });

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof createClientRouter>;
  }
}

/** The screens of a client at their URLs. The web client and the Tauri App share these routes. */
export function Routes({ client }: { readonly client: Client }) {
  const [router] = useState(() => createClientRouter(client));
  return <RouterProvider router={router} />;
}
