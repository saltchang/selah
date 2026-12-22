import { useLingui } from "@lingui/react";
import type { AppSignInRequest } from "@selah/core/application/identity";
import type { MemberGateway } from "@selah/core/application/member";
import { Link } from "@selah/ui/Link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createRootRouteWithContext,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
  useMatch,
  useLocation,
  useNavigate,
  useElementScrollRestoration,
  useRouter,
} from "@tanstack/react-router";
import {
  createContext,
  lazy,
  use,
  useCallback,
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactElement,
} from "react";
import { RouterProvider as DesignSystemRouter } from "react-aria-components";
import * as v from "valibot";
import { AppSignIn, type AuthorizeAppAction } from "./AppSignIn";
import type { CopyText } from "./Invitations";
import type { LibraryActions } from "./MusicWorkList";
import { SetPassword, type SetPasswordAction } from "./SetPassword";
import { LoadError } from "./errors";
import { Shell } from "./Shell";
import {
  googleSignIn,
  SignIn,
  useProviders,
  type ListSignInProviders,
  type RequestSignInLinkAction,
  type SignInAction,
  type SignInMethodsAction,
  type SignInNotice,
  type SignInOffer,
} from "./SignIn";
import { SignInWithLink, type SignInWithLinkAction } from "./SignInWithLink";
import { SignOut, type SignOutAction } from "./SignOut";

export interface SignInScreenProps {
  readonly notice: SignInNotice;
  readonly onSignedIn: () => void;
}

export interface IdentityActions {
  readonly setPassword: SetPasswordAction;
  readonly signIn: SignInAction;
  readonly signOut: SignOutAction;
  readonly listSignInProviders: ListSignInProviders;
  readonly signInMethods: SignInMethodsAction;
  readonly requestSignInLink: RequestSignInLinkAction;
  readonly signInWithLink: SignInWithLinkAction;
}

/** The pages that only the web client has, with what the link that opened the web client carried. */
export interface WebPages {
  readonly identity: IdentityActions;
  readonly setupToken: string | null;
  readonly signInLinkToken: string | null;
  readonly authorizeApp: AuthorizeAppAction;
  /** Null unless the server sent the prerendered sign-in page, which it sends only to a browser without a session. */
  readonly offer: SignInOffer | null;
}

/** What the members' page and the page of an invitation link need. */
export interface Membership {
  readonly members: MemberGateway;
  readonly copy: CopyText;
  /** The token of the invitation link that opened the client. */
  readonly invitationToken: string | null;
}

export interface Client {
  readonly library: LibraryActions;
  readonly membership: Membership;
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

/** Starts the session of the member who signed in, without what the client loaded for the member before. */
const useStartSession = () => {
  const { signedIn } = useSession();
  const queryClient = useQueryClient();
  return useCallback(() => {
    queryClient.clear();
    signedIn();
  }, [queryClient, signedIn]);
};

const focusHeading = (): boolean => {
  const heading = document.querySelector<HTMLElement>("main h1");
  if (heading === null) return false;
  heading.tabIndex = -1;
  heading.focus();
  return true;
};

// Moves the focus to the new screen's heading after a navigation, so a screen reader reads where the member is.
function FocusOnNavigation() {
  const router = useRouter();
  useEffect(() => {
    // The page the client opens with keeps the focus where it is.
    let shown = router.state.resolvedLocation?.href;
    // A screen that loads on its own shows its heading after the navigation resolves.
    const waiting = new MutationObserver(() => {
      if (focusHeading()) waiting.disconnect();
    });
    const unsubscribe = router.subscribe("onResolved", () => {
      waiting.disconnect();
      const href = router.state.resolvedLocation?.href;
      const opened = shown === undefined || href === shown;
      shown = href;
      if (opened || focusHeading()) return;
      waiting.observe(document.body, { childList: true, subtree: true });
    });
    return () => {
      unsubscribe();
      waiting.disconnect();
    };
  }, [router]);
  return null;
}

// The router restores the scroll position before a screen's data arrives when the client opens on a back navigation,
// so this scrolls there once the page is tall enough, unless the member scrolls or types first.
function RestoreScrollOnOpen() {
  const [savedOnOpen] = useState(
    useElementScrollRestoration({ getElement: () => window }),
  );
  useEffect(() => {
    if (savedOnOpen === undefined || savedOnOpen.scrollY === 0) return;
    const observer = new ResizeObserver(() => {
      if (
        document.documentElement.scrollHeight - innerHeight <
        savedOnOpen.scrollY
      )
        return;
      stop();
      scrollTo(savedOnOpen.scrollX, savedOnOpen.scrollY);
    });
    const inputs = ["wheel", "touchstart", "keydown", "pointerdown"] as const;
    const stop = () => {
      observer.disconnect();
      for (const input of inputs) removeEventListener(input, stop);
    };
    observer.observe(document.body);
    for (const input of inputs) addEventListener(input, stop, { once: true });
    return stop;
  }, [savedOnOpen]);
  return null;
}

// A link to the API, such as the Google sign-in, or to another scheme, such as the App's deep link, leaves the client.
const leavesClient = (to: string): boolean =>
  to.startsWith("/api/") || /^[a-z][a-z\d+.-]*:/iu.test(to);

const useOwnRole = ({ ownRole }: Pick<MemberGateway, "ownRole">) =>
  useQuery({
    queryKey: ["own-role"],
    queryFn: async () => {
      const result = await ownRole();
      if (!result.ok) throw new LoadError(result.error);
      return result.value;
    },
  }).data;

const administration = /*i18n*/ {
  id: "admin.title",
  message: "Administration",
};

function AdminEntry({ members }: Pick<Membership, "members">) {
  const { _ } = useLingui();
  return useOwnRole(members) === "administrator" ? (
    <Link variant="plain" href="/admin/members">
      {_(administration)}
    </Link>
  ) : null;
}

function Root() {
  const { signOut, guest, membership } = rootRoute.useRouteContext();
  const router = useRouter();
  const [signIn, setSignIn] = useState<Session["signIn"]>(
    guest ? { notice: null } : null,
  );
  const [change] = useState(() => ({
    showSignIn: (notice: SignInNotice) => setSignIn({ notice }),
    signedIn: () => setSignIn(null),
  }));
  const session: Session = { signIn, ...change };
  const home = useMatch({ from: homeRoute.id, shouldThrow: false });
  const admin = useMatch({ from: adminMembersRoute.id, shouldThrow: false });

  return (
    <SessionContext value={session}>
      <DesignSystemRouter
        navigate={(to) => {
          if (leavesClient(to)) window.location.assign(to);
          else void router.navigate({ to });
        }}
        useHref={(to) =>
          leavesClient(to) ? to : router.buildLocation({ to }).href
        }
      >
        <Shell
          onUnauthenticated={() => session.showSignIn(null)}
          actions={
            home !== undefined && signIn === null ? (
              <>
                <AdminEntry members={membership.members} />
                <SignOut
                  signOut={signOut}
                  onSignedOut={() => session.showSignIn(null)}
                />
              </>
            ) : null
          }
          isManagePage={admin !== undefined && signIn === null}
        >
          <Outlet />
        </Shell>
        <FocusOnNavigation />
        <RestoreScrollOnOpen />
      </DesignSystemRouter>
    </SessionContext>
  );
}

// A visitor's first page is the sign-in screen, so the pages it does not show load on their own.
const NotFound = lazy(() => import("./NotFound"));
const MusicWorkList = lazy(() => import("./MusicWorkList"));
const AdminMembers = lazy(() => import("./AdminMembers"));
const AcceptInvitation = lazy(() => import("./AcceptInvitation"));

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
    const { signIn } = useSession();
    const startSession = useStartSession();
    return signIn === null ? (
      <Outlet />
    ) : (
      <SignInScreen notice={signIn.notice} onSignedIn={startSession} />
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

const webOnly = (
  Page: (props: { readonly web: WebPages }) => ReactElement | null,
): (() => ReactElement | null) =>
  function WebOnly() {
    const { web } = rootRoute.useRouteContext();
    return web === null ? <NotFound /> : <Page web={web} />;
  };

function GoHome() {
  const navigate = useNavigate();
  useEffect(() => {
    void navigate({ to: "/", replace: true });
  }, [navigate]);
  return null;
}

const adminMembersRoute = createRoute({
  getParentRoute: () => memberRoute,
  path: "/admin/members",
  component: function AdminMembersPage() {
    const { members, copy } = adminMembersRoute.useRouteContext().membership;
    const role = useOwnRole(members);
    return role === undefined || role === "administrator" ? (
      <AdminMembers members={members} copy={copy} />
    ) : (
      <GoHome />
    );
  },
});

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
    const { library } = appSignInRoute.useRouteContext();
    const { showSignIn } = useSession();
    return request === null ? (
      <GoHome />
    ) : (
      <AppSignIn
        list={library.list}
        authorizeApp={authorizeApp}
        request={request}
        onUnauthenticated={() => showSignIn(null)}
      />
    );
  }),
});

const neverChanges = () => () => {};

const appSignInOf = (
  onAppSignIn: boolean,
  hydrated: boolean,
  hash: string,
): AppSignInRequest | "unread" | null => {
  if (!onAppSignIn) return null;
  return hydrated ? appSignInRequestOf(hash) : "unread";
};

/** The web client's sign-in page. On `/app-sign-in`, a sign-in with Google or with a link carries the App sign-in request. */
export function WebSignIn({ notice, onSignedIn }: SignInScreenProps) {
  const { web } = rootRoute.useRouteContext();
  const { hash } = useLocation();
  const onAppSignIn =
    useMatch({ from: appSignInRoute.id, shouldThrow: false }) !== undefined;
  // The server cannot prerender the App sign-in request (docs/architecture/architecture.md#預先渲染的登入頁 rule 6).
  const hydrated = useSyncExternalStore(
    neverChanges,
    () => true,
    () => false,
  );
  if (web === null) return <NotFound />;
  const { identity } = web;
  return (
    <SignIn
      signIn={identity.signIn}
      listProviders={identity.listSignInProviders}
      signInMethods={identity.signInMethods}
      requestSignInLink={identity.requestSignInLink}
      notice={notice}
      offer={web.offer}
      appSignIn={appSignInOf(onAppSignIn, hydrated, hash)}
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
    const { showSignIn } = useSession();
    const startSession = useStartSession();
    const navigate = useNavigate();
    return signInLinkToken === null ? (
      <GoHome />
    ) : (
      <SignInWithLink
        signInWithLink={identity.signInWithLink}
        token={signInLinkToken}
        onSignedIn={(app) => {
          startSession();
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

const noProviders: ListSignInProviders = () =>
  Promise.resolve({ ok: true, value: [] });

const invitationRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/invitation",
  component: function Invitation() {
    const { membership, web } = invitationRoute.useRouteContext();
    const { showSignIn } = useSession();
    const navigate = useNavigate();
    // A sign-in with Google returns to the browser, so the Tauri App offers none here.
    const providers = useProviders(
      web?.identity.listSignInProviders ?? noProviders,
      null,
    );
    return membership.invitationToken === null ? (
      <GoHome />
    ) : (
      <AcceptInvitation
        invitation={membership.members}
        token={membership.invitationToken}
        googleUrl={providers.includes("google") ? googleSignIn : null}
        onAccepted={() => {
          showSignIn("passwordSet");
          void navigate({ to: "/", replace: true });
        }}
      />
    );
  },
});

// Shows the sign-in page at the home URL with the failure, so the address bar and a reload do not keep it.
const signInFailedRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/sign-in-failed",
  component: webOnly(function SignInFailed() {
    const { showSignIn } = useSession();
    const navigate = useNavigate();
    useEffect(() => {
      showSignIn("providerFailed");
      void navigate({ to: "/", replace: true });
    }, [showSignIn, navigate]);
    return null;
  }),
});

const routeTree = rootRoute.addChildren([
  memberRoute.addChildren([homeRoute, adminMembersRoute, appSignInRoute]),
  setupPasswordRoute,
  signInLinkRoute,
  signInFailedRoute,
  invitationRoute,
]);

/** The router of a client's screens. The web client and the Tauri App share these routes. */
export const clientRouter = (client: Client) =>
  createRouter({ routeTree, context: client, scrollRestoration: true });

export type ClientRouter = ReturnType<typeof clientRouter>;

declare module "@tanstack/react-router" {
  interface Register {
    router: ClientRouter;
  }
}

/** The screens of a client at their URLs. */
export function Routes({ client }: { readonly client: Client }) {
  const [router] = useState(() => clientRouter(client));
  return <RouterProvider router={router} />;
}
