import { useLingui } from "@lingui/react";
import type { AppSignInRequest } from "@selah/core/application/identity";
import type { MemberGateway } from "@selah/core/application/member";
import { canChangeMusicWorks } from "@selah/core/domain/role";
import { searchFor, type SearchQuery } from "@selah/core/domain/search";
import type { PasskeyGateway } from "@selah/core/application/passkey";
import type { ReauthenticationPrompt } from "@selah/core/application/reauthentication";
import type { TotpGateway } from "@selah/core/application/totp";
import { Link } from "@selah/ui/Link";
import { useQueryClient } from "@tanstack/react-query";
import {
  createRootRouteWithContext,
  createRoute,
  createRouter,
  lazyRouteComponent,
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
  Suspense,
  use,
  useCallback,
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactElement,
} from "react";
import { RouterProvider as DesignSystemRouter } from "react-aria-components";
import * as v from "valibot";
import type { AuthorizeAppAction } from "./AppSignIn";
import { focusHeading } from "./focusHeading";
import { MemberActions } from "./MemberActions";
import type { Message } from "./errors";
import type { CopyText } from "./Invitations";
import type { LibraryActions } from "./MusicWorkList";
import type { ReauthenticationStepProps } from "./Reauthentication";
import type { SetPasswordAction } from "./SetPassword";
import { useRole, type CurrentRole } from "./queries";
import type { PanelState, RecordLink } from "./recordLink";
import { scorePlaceOf, type ScorePlace } from "./scorePlace";
import {
  paramsOf,
  parseSearch,
  queryOf,
  stringifySearch,
  type SearchParams,
} from "./searchParams";
import { PageMain, Shell } from "./Shell";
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
  type SignInWithPasskeyAction,
} from "./SignIn";
import type { SignInWithLinkAction } from "./SignInWithLink";
import { SignOut, type SignOutAction } from "./SignOut";
import type { FinishSignInAction } from "./TotpStep";
import { useOnline } from "./useOnline";
import { enterFullScreen } from "./useServiceMode";

export interface SignInScreenProps {
  readonly notice: SignInNotice;
  readonly onSignedIn: () => void;
}

export interface IdentityActions {
  readonly setPassword: SetPasswordAction;
  readonly signIn: SignInAction;
  readonly finishSignIn: FinishSignInAction;
  readonly signOut: SignOutAction;
  readonly listSignInProviders: ListSignInProviders;
  readonly signInMethods: SignInMethodsAction;
  readonly requestSignInLink: RequestSignInLinkAction;
  readonly signInWithLink: SignInWithLinkAction;
  readonly signInWithPasskey: SignInWithPasskeyAction;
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

export interface Reauthentication {
  readonly prompt: ReauthenticationPrompt;
  /** How the client verifies the member again, in the dialog that opens while the prompt is open. */
  readonly Step: (props: ReauthenticationStepProps) => ReactElement;
}

export interface Client {
  readonly library: LibraryActions;
  readonly totp: TotpGateway;
  readonly passkeys: PasskeyGateway;
  readonly membership: Membership;
  readonly reauthentication: Reauthentication;
  readonly signOut: SignOutAction;
  /** The client's sign-in screen, which a member's URL shows while no member is signed in. */
  readonly SignInScreen: (props: SignInScreenProps) => ReactElement;
  /** True when the client knows at start that no member is signed in. Otherwise the first unauthenticated response shows the sign-in screen. */
  readonly guest: boolean;
  /** Null in the Tauri App, which shows the not-found page at the URLs of these pages. */
  readonly web: WebPages | null;
}

declare module "@tanstack/react-router" {
  interface HistoryState extends PanelState {}
}

type LinkOptions = Partial<RecordLink>;

declare module "react-aria-components" {
  interface RouterConfig {
    readonly routerOptions: LinkOptions;
  }
}

const offlineMessage: Message = /*i18n*/ {
  id: "offline.status",
  message: "You are offline. Connect to change music works and versions.",
};

export const adminOfflineMessage: Message = /*i18n*/ {
  id: "admin.offline",
  message: "You are offline. Connect to manage members and invitations.",
};

interface Session {
  /** The screen that a member's URL shows in place of its own. Null while the client shows a member's screens. */
  readonly gate:
    | { readonly screen: "signIn"; readonly notice: SignInNotice }
    | { readonly screen: "setUpMfa" }
    | null;
  readonly showSignIn: (notice: SignInNotice) => void;
  readonly showMfaSetup: () => void;
  readonly signedIn: () => void;
}

const SessionContext = createContext<Session | null>(null);

const useSession = (): Session => {
  const session = use(SessionContext);
  if (session === null) throw new Error("useSession outside the root route");
  return session;
};

/** Starts the session of the member who signed in or set up MFA, without what the client loaded for the member before. */
const useStartSession = () => {
  const { library } = rootRoute.useRouteContext();
  const { forget } = library.recentVersions;
  const { signedIn } = useSession();
  const queryClient = useQueryClient();
  return useCallback(() => {
    queryClient.clear();
    void forget();
    signedIn();
  }, [forget, queryClient, signedIn]);
};

type HistoryState = Readonly<{ panel?: number; __TSR_index: number }>;

// The side panel takes the focus when it opens, and gives it back to the link when it closes. A link in the panel that
// leads to another page goes forward instead.
const isPanelMove = (from?: HistoryState, to?: HistoryState): boolean => {
  if (from === undefined || to === undefined) return false;
  const closes = from.panel !== undefined && to.__TSR_index < from.__TSR_index;
  return to.panel !== undefined || closes;
};

type SearchLocation = Readonly<{
  pathname: string;
  search: Readonly<{ q?: string }>;
  state: HistoryState;
}>;

// The focus stays on the filter that the member changes.
const isFilterChange = (from?: SearchLocation, to?: SearchLocation): boolean =>
  from?.pathname === "/search" &&
  to?.pathname === "/search" &&
  from.search.q === to.search.q;

// The focus stays on the control that changes the score type or the page.
const isScorePlaceChange = (
  from?: SearchLocation,
  to?: SearchLocation,
): boolean =>
  from !== undefined &&
  from.pathname === to?.pathname &&
  /\/(?:score|service)$/u.test(from.pathname);

// Service mode takes the place of the side panel, which stays in the history for the way back.
const startsService = (from?: SearchLocation, to?: SearchLocation): boolean =>
  from?.pathname !== to?.pathname && to?.pathname.endsWith("/service") === true;

const keepsFocus = (from?: SearchLocation, to?: SearchLocation): boolean =>
  (isPanelMove(from?.state, to?.state) && !startsService(from, to)) ||
  isFilterChange(from, to) ||
  isScorePlaceChange(from, to);

// Moves the focus to the new screen's heading after a navigation, so a screen reader reads where the member is.
function FocusOnNavigation() {
  const router = useRouter();
  useEffect(() => {
    // The page the client opens with keeps the focus where it is.
    let shown = router.state.resolvedLocation;
    // A screen that loads on its own shows its heading after the navigation resolves.
    const waiting = new MutationObserver(() => {
      if (focusHeading()) waiting.disconnect();
    });
    const unsubscribe = router.subscribe("onResolved", () => {
      waiting.disconnect();
      const next = router.state.resolvedLocation;
      const opened = shown === undefined || next?.href === shown.href;
      const stays = keepsFocus(shown, next);
      shown = next;
      if (opened || stays || focusHeading()) return;
      waiting.observe(document.body, { childList: true, subtree: true });
    });
    return () => {
      unsubscribe();
      waiting.disconnect();
    };
  }, [router]);
  return null;
}

type PanelLocation = Readonly<{ state: Readonly<{ panel?: number }> }>;
type PanelNavigation = Readonly<{
  fromLocation?: PanelLocation;
  toLocation: PanelLocation;
}>;

// The side panel of a record opened from another gives the focus back to a link of the closed record, so this gives it
// to the link that opened the first one.
function ReturnFocusOnClose() {
  const router = useRouter();
  useEffect(() => {
    let opener: Element | null = null;
    const isOpening = ({ fromLocation, toLocation }: PanelNavigation) =>
      fromLocation?.state.panel === undefined &&
      toLocation.state.panel !== undefined;
    const giveBack = () => {
      const link = opener;
      opener = null;
      if (document.activeElement !== document.body) return;
      if (link instanceof HTMLElement) link.focus({ preventScroll: true });
    };
    const stopRemembering = router.subscribe(
      "onBeforeNavigate",
      (event: PanelNavigation) => {
        if (isOpening(event)) opener = document.activeElement;
      },
    );
    const stopReturning = router.subscribe(
      "onResolved",
      ({ toLocation }: PanelNavigation) => {
        if (toLocation.state.panel === undefined)
          requestAnimationFrame(giveBack);
      },
    );
    return () => {
      stopRemembering();
      stopReturning();
    };
  }, [router]);
  return null;
}

// The router restores the scroll position before a screen's data arrives when the client opens on a back navigation,
// so this scrolls there once the page is tall enough, unless the member scrolls, presses or types first. It leaves the
// page as it is under the side panel, which a scroll of the page closes.
function RestoreScrollOnOpen() {
  const saved = useElementScrollRestoration({ getElement: () => window });
  const isPanel = useOpenedRecord() === "panel";
  const [savedOnOpen] = useState(isPanel ? undefined : saved);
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
    // Assistive technology may send only a click.
    const inputs = [
      "wheel",
      "touchstart",
      "keydown",
      "pointerdown",
      "click",
    ] as const;
    // React Aria stops the presses on its buttons and links, so this listens before they do.
    const first = { capture: true };
    const stop = () => {
      observer.disconnect();
      for (const input of inputs) removeEventListener(input, stop, first);
    };
    observer.observe(document.body);
    for (const input of inputs) addEventListener(input, stop, first);
    return stop;
  }, [savedOnOpen]);
  return null;
}

// A link to the API, such as the Google sign-in, or to another scheme, such as the App's deep link, leaves the client.
const leavesClient = (to: string): boolean =>
  to.startsWith("/api/") || /^[a-z][a-z\d+.-]*:/iu.test(to);

const administration = /*i18n*/ {
  id: "admin.title",
  message: "Administration",
};

function AdminEntry({ role }: { readonly role: CurrentRole }) {
  const { _ } = useLingui();
  return useRole(role).data === "administrator" ? (
    <Link variant="plain" href="/admin/members">
      {_(administration)}
    </Link>
  ) : null;
}

const usePageOfflineMessage = (changesLibrary: boolean, isAdmin: boolean) => {
  const online = useOnline();
  if (online) return undefined;
  if (isAdmin) return adminOfflineMessage;
  return changesLibrary ? offlineMessage : undefined;
};

/** Which kind of page the URL shows. Service mode fills the window like the page of a record. The sign-in screen takes the place of each of them. */
const useShownPage = (isSignedIn: boolean) => {
  const library = useMatch({ from: libraryRoute.id, shouldThrow: false });
  const admin = useMatch({ from: adminMembersRoute.id, shouldThrow: false });
  const newWork = useMatch({ from: newWorkRoute.id, shouldThrow: false });
  const service = useMatch({ from: serviceRoute.id, shouldThrow: false });
  const isMember = isSignedIn && library !== undefined;
  return {
    isMember,
    isRecordPage:
      (useOpenedRecord() === "page" && isMember) ||
      (isSignedIn && service !== undefined),
    isAdmin: isSignedIn && admin !== undefined,
    isNewWork: isSignedIn && newWork !== undefined,
  };
};

function HeaderActions() {
  const { signOut, library } = rootRoute.useRouteContext();
  const { gate, showSignIn } = useSession();
  const member = useMatch({ from: memberRoute.id, shouldThrow: false });
  const works = useMatch({ from: libraryRoute.id, shouldThrow: false });
  const settings = useMatch({ from: settingsRoute.id, shouldThrow: false });
  const onSignedOut = () => showSignIn(null);

  if (gate?.screen === "setUpMfa" && member !== undefined)
    return <SignOut signOut={signOut} onSignedOut={onSignedOut} />;
  if (gate !== null || (works ?? settings) === undefined) return null;
  return (
    <>
      {works !== undefined && <AdminEntry role={library.role} />}
      <MemberActions
        linkTo={works === undefined ? "/" : "/settings"}
        signOut={signOut}
        onSignedOut={onSignedOut}
      />
    </>
  );
}

function Reauthenticate() {
  const { reauthentication } = rootRoute.useRouteContext();
  const { prompt, Step } = reauthentication;
  const { showSignIn } = useSession();
  const isOpen = useSyncExternalStore(
    prompt.subscribe,
    prompt.isOpen,
    prompt.isOpen,
  );
  return isOpen ? (
    // Keeps the page in view while the code of the dialog loads.
    <Suspense>
      <ReauthenticationDialog onCancel={() => prompt.settle(false)}>
        <Step
          onVerified={() => prompt.settle(true)}
          onSignedOut={() => showSignIn(null)}
        />
      </ReauthenticationDialog>
    </Suspense>
  ) : null;
}

function Root() {
  const { guest, reauthentication, library } = rootRoute.useRouteContext();
  const router = useRouter();
  const [gate, setGate] = useState<Session["gate"]>(
    guest ? { screen: "signIn", notice: null } : null,
  );
  const [change] = useState(() => ({
    showSignIn: (notice: SignInNotice) => {
      reauthentication.prompt.settle(false);
      setGate({ screen: "signIn", notice });
    },
    showMfaSetup: () => setGate({ screen: "setUpMfa" }),
    signedIn: () => setGate(null),
  }));
  const session: Session = { gate, ...change };
  const { forget } = library.recentVersions;
  const isSignIn = gate?.screen === "signIn";
  // A sign-in with Google leaves the client, so the copy goes before the next member signs in.
  useEffect(() => {
    if (isSignIn) void forget();
  }, [isSignIn, forget]);
  const { isMember, isRecordPage, isAdmin, isNewWork } = useShownPage(
    gate === null,
  );
  const pageOfflineMessage = usePageOfflineMessage(
    isMember || isNewWork,
    isAdmin,
  );

  return (
    <SessionContext value={session}>
      <DesignSystemRouter
        navigate={(to, options: LinkOptions | undefined) => {
          if (leavesClient(to)) window.location.assign(to);
          // Unlike `to`, `href` may have a query.
          else void router.navigate({ href: to, ...options });
        }}
      >
        <Shell
          onUnauthenticated={() => session.showSignIn(null)}
          onMfaRequired={session.showMfaSetup}
          offlineMessage={pageOfflineMessage}
          isRecordPage={isRecordPage}
          actions={<HeaderActions />}
          isManagePage={isAdmin || isNewWork}
        >
          <>
            <Outlet />
            <Reauthenticate />
          </>
        </Shell>
        <FocusOnNavigation />
        <ReturnFocusOnClose />
        <RestoreScrollOnOpen />
      </DesignSystemRouter>
    </SessionContext>
  );
}

// A visitor's first page is the sign-in screen, so the pages it does not show load on their own.
const NotFound = lazy(() => import("./NotFound"));
// Unlike `lazy`, it renders at once after `preload`. React would show the fallback for 300 ms.
const Home = lazyRouteComponent(() => import("./Home"));
const SearchResults = lazy(() => import("./SearchResults"));
const Settings = lazy(() => import("./Settings"));
const SetUpMfa = lazy(() => import("./SetUpMfa"));
const TotpStep = lazy(() => import("./TotpStep"));
const AdminMembers = lazy(() => import("./AdminMembers"));
const AcceptInvitation = lazy(() => import("./AcceptInvitation"));
const AppSignIn = lazy(() => import("./AppSignIn"));
const SetPassword = lazy(() => import("./SetPassword"));
const SignInWithLink = lazy(() => import("./SignInWithLink"));
const ReauthenticationDialog = lazy(async () => ({
  default: (await import("./Reauthentication")).ReauthenticationDialog,
}));
const MusicWorkDetail = lazy(() => import("./MusicWorkDetail"));
const NewMusicWork = lazy(() => import("./NewMusicWork"));
const VersionDetail = lazy(() => import("./VersionDetail"));
const VersionLyrics = lazy(() => import("./VersionLyrics"));
const VersionScore = lazy(() => import("./VersionScore"));
const VersionService = lazy(() => import("./VersionService"));
const PersonDetail = lazy(() => import("./PersonDetail"));

const rootRoute = createRootRouteWithContext<Client>()({
  component: Root,
  notFoundComponent: NotFound,
});

// The routes under it need a signed-in member. Without one, it shows the sign-in screen at the same URL,
// so the screen of the URL comes back after the sign-in. The screen to set up MFA works the same way.
const memberRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: "member",
  component: function Member() {
    const { SignInScreen, totp, passkeys } = memberRoute.useRouteContext();
    const { gate } = useSession();
    const startSession = useStartSession();
    if (gate === null) return <Outlet />;
    return gate.screen === "signIn" ? (
      <SignInScreen notice={gate.notice} onSignedIn={startSession} />
    ) : (
      <SetUpMfa totp={totp} passkeys={passkeys} onDone={startSession} />
    );
  },
});

/** How the URL shows a record: in the side panel over the list, as a full page, or not at all. */
function useOpenedRecord(): "panel" | "page" | null {
  const record = useMatch({ from: recordRoute.id, shouldThrow: false });
  if (record === undefined) return null;
  return record.context.panel > 0 ? "panel" : "page";
}

/** The search of the URL, also under the side panel. Undefined for the home page. */
function useSearched(): SearchParams | undefined {
  const search = useMatch({ from: searchRoute.id, shouldThrow: false });
  const record = useMatch({ from: recordRoute.id, shouldThrow: false });
  return search?.search ?? record?.context.under;
}

/** The home page with the verse of the day on which the member opened it. */
function TodaysHome(
  props: Readonly<Omit<Parameters<typeof Home>[0], "today">>,
): ReactElement {
  const [today] = useState(() => new Date());
  return <Home {...props} today={today} />;
}

/** The home page or the results of a search. */
function Records(): ReactElement {
  const { library } = libraryRoute.useRouteContext();
  const navigate = useNavigate();
  const searched = useSearched();
  const open = (query: SearchQuery, resetScroll = true) =>
    void navigate({ to: "/search", search: paramsOf(query), resetScroll });
  // They share a route, so without a boundary of its own a screen whose code loads leaves the other in view, and the
  // focus moves to the heading that then goes away.
  if (searched === undefined)
    return (
      // The height keeps the footer out of view, so the recent versions move nothing in view when they load.
      <div key="home" className="flex min-h-dvh flex-col gap-6">
        <Suspense>
          <TodaysHome
            library={library}
            onSearch={(text) => open(searchFor(text))}
          />
        </Suspense>
      </div>
    );
  return (
    <Suspense key="search">
      <SearchResults
        query={queryOf(searched)}
        library={library}
        onSearch={open}
        onFilter={(query) => open(query, false)}
      />
    </Suspense>
  );
}

// The home page, the search and a record share this route, so what the member opened a record from stays as it is under
// the side panel.
function Library(): ReactElement {
  return (
    <>
      {useOpenedRecord() === "page" ? null : <Records />}
      <Outlet />
    </>
  );
}

const libraryRoute = createRoute({
  getParentRoute: () => memberRoute,
  id: "library",
  component: Library,
});

const homeRoute = createRoute({
  getParentRoute: () => libraryRoute,
  path: "/",
  // A visitor sees the sign-in screen at this URL, which does not need the home page.
  loader: ({
    context,
  }: {
    readonly context: Readonly<Pick<Client, "guest">>;
  }) => (context.guest ? undefined : Home.preload?.()),
});

const searchRoute = createRoute({
  getParentRoute: () => libraryRoute,
  path: "/search",
  validateSearch: (params: Readonly<Record<string, unknown>>) =>
    paramsOf(queryOf(params)),
});

const recordRoute = createRoute({
  getParentRoute: () => libraryRoute,
  id: "record",
  // While the code of the detail loads, the list stays in view and keeps the focus, which returns to it on close.
  wrapInSuspense: true,
  // The router changes its location before its matches, so a screen that read the location would show the panel as a
  // page while it closes, and lose the list under it.
  beforeLoad: ({
    location,
  }: {
    readonly location: Readonly<{ state: PanelState }>;
  }) => ({
    panel: location.state.panel ?? 0,
    under: location.state.under,
  }),
});

/** Where the opened record shows, and how it closes: the panel to the list under it, and the page to `parent`. */
const useRecordPlace = () => {
  const router = useRouter();
  const { panel } = recordRoute.useRouteContext();
  return {
    presentation: panel > 0 ? ("panel" as const) : ("page" as const),
    // DetailLayout asks about unsaved changes before it closes the panel, so the blocker does not ask again.
    close: (parent: string) =>
      panel > 0
        ? router.history.go(-panel, { ignoreBlocker: true })
        : void router.navigate({ to: parent }),
  };
};

const workRoute = createRoute({
  getParentRoute: () => recordRoute,
  path: "/works/$workId",
  component: function Work(): ReactElement {
    const { library } = workRoute.useRouteContext();
    const { workId } = workRoute.useParams();
    const { presentation, close } = useRecordPlace();
    return (
      <MusicWorkDetail
        key={workId}
        id={workId}
        library={library}
        presentation={presentation}
        onClose={() => close("/")}
      />
    );
  },
});

const newWorkRoute = createRoute({
  getParentRoute: () => memberRoute,
  path: "/works/new",
  component: function NewWork(): ReactElement {
    const { library } = newWorkRoute.useRouteContext();
    const navigate = useNavigate();
    const { data: role } = useRole(library.role);
    return role === undefined || canChangeMusicWorks(role) ? (
      <NewMusicWork
        library={library}
        isAdministrator={role === "administrator"}
        // The work exists, so the blocker does not ask about the form.
        onCreated={(id) =>
          navigate({
            to: "/works/$workId",
            params: { workId: id },
            replace: true,
            ignoreBlocker: true,
          })
        }
        onClose={() => void navigate({ to: "/" })}
      />
    ) : (
      <PageMain>
        <NotFound />
      </PageMain>
    );
  },
});

const versionRoute = createRoute({
  getParentRoute: () => recordRoute,
  path: "/versions/$versionId",
  component: function Version(): ReactElement {
    const { library } = versionRoute.useRouteContext();
    const { versionId } = versionRoute.useParams();
    const { presentation, close } = useRecordPlace();
    return (
      <VersionDetail
        key={versionId}
        id={versionId}
        library={library}
        presentation={presentation}
        onClose={(workId) => close(workId === null ? "/" : `/works/${workId}`)}
      />
    );
  },
});

const lyricsRoute = createRoute({
  getParentRoute: () => recordRoute,
  path: "/versions/$versionId/lyrics",
  component: function VersionLyricsPage(): ReactElement {
    const { library } = lyricsRoute.useRouteContext();
    const { versionId } = lyricsRoute.useParams();
    const { presentation, close } = useRecordPlace();
    return (
      <VersionLyrics
        key={versionId}
        id={versionId}
        library={library}
        presentation={presentation}
        onClose={() => close(`/versions/${versionId}`)}
      />
    );
  },
});

// Service mode and the score page share one entry of the history, so the browser's back leaves both, and the side panel
// under them stays open.
const inPlace = (search: ScorePlace) => ({
  search,
  replace: true,
  state: true as const,
  resetScroll: false,
});

const scoreRoute = createRoute({
  getParentRoute: () => recordRoute,
  path: "/versions/$versionId/score",
  validateSearch: scorePlaceOf,
  component: function VersionScorePage(): ReactElement {
    const { library } = scoreRoute.useRouteContext();
    const { versionId } = scoreRoute.useParams();
    const search = scoreRoute.useSearch();
    const navigate = scoreRoute.useNavigate();
    const { presentation, close } = useRecordPlace();
    return (
      <VersionScore
        key={versionId}
        id={versionId}
        library={library}
        place={search}
        onTypeChange={(next) =>
          void navigate({
            search: { type: next },
            replace: true,
            // Keeps the side panel open.
            state: true,
            resetScroll: false,
          })
        }
        onStartService={(place) => {
          enterFullScreen();
          void navigate({
            to: "/versions/$versionId/service",
            params: { versionId },
            ...inPlace(place),
          });
        }}
        presentation={presentation}
        onClose={() => close(`/versions/${versionId}`)}
      />
    );
  },
});

const serviceRoute = createRoute({
  getParentRoute: () => memberRoute,
  path: "/versions/$versionId/service",
  validateSearch: scorePlaceOf,
  component: function VersionServicePage(): ReactElement {
    const { library } = serviceRoute.useRouteContext();
    const { versionId } = serviceRoute.useParams();
    const navigate = serviceRoute.useNavigate();
    return (
      <VersionService
        key={versionId}
        id={versionId}
        library={library}
        place={serviceRoute.useSearch()}
        onMove={(place) => void navigate({ to: ".", ...inPlace(place) })}
        onLeave={(place) =>
          void navigate({
            to: "/versions/$versionId/score",
            params: { versionId },
            ...inPlace(place),
          })
        }
      />
    );
  },
});

const personRoute = createRoute({
  getParentRoute: () => recordRoute,
  path: "/people/$personId",
  component: function Person(): ReactElement {
    const { library } = personRoute.useRouteContext();
    const { personId } = personRoute.useParams();
    const { presentation, close } = useRecordPlace();
    return (
      <PersonDetail
        key={personId}
        id={personId}
        library={library}
        presentation={presentation}
        onClose={() => close("/")}
      />
    );
  },
});

const settingsRoute = createRoute({
  getParentRoute: () => memberRoute,
  path: "/settings",
  component: function PersonalSettings() {
    const { totp, passkeys } = settingsRoute.useRouteContext();
    return <Settings totp={totp} passkeys={passkeys} />;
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
    const { library, membership } = adminMembersRoute.useRouteContext();
    const { members, copy } = membership;
    const { data: role } = useRole(library.role);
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
  reauthenticate: v.optional(v.string()),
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
        ...(fragment.output.reauthenticate !== undefined && {
          reauthenticate: true,
        }),
      }
    : null;
};

/** True when the fragment says that the server waits for a code, as its redirect after a sign-in with Google does. */
const waitsForCode = (hash: string): boolean =>
  new URLSearchParams(hash).has("totp");

const fragmentOf = (app: AppSignInRequest | null, needsCode: boolean): string =>
  new URLSearchParams({
    ...(app && { code_challenge: app.codeChallenge, state: app.state }),
    ...(app?.reauthenticate && { reauthenticate: "" }),
    ...(needsCode && { totp: "" }),
  }).toString();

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

/**
 * The web client's sign-in page, and its TOTP step while the URL's fragment has `totp`. On `/app-sign-in`, a sign-in
 * with Google or with a link carries the App sign-in request.
 */
export function WebSignIn({ notice, onSignedIn }: SignInScreenProps) {
  const { web } = rootRoute.useRouteContext();
  const { hash } = useLocation();
  const { showSignIn } = useSession();
  const navigate = useNavigate();
  const onAppSignIn =
    useMatch({ from: appSignInRoute.id, shouldThrow: false }) !== undefined;
  // The server cannot prerender what the fragment says (docs/architecture/architecture.md#預先渲染的登入頁 rule 6).
  const hydrated = useSyncExternalStore(
    neverChanges,
    () => true,
    () => false,
  );
  if (web === null) return <NotFound />;
  const { identity } = web;
  const showStep = (needsCode: boolean) =>
    void navigate({
      to: ".",
      search: true,
      hash: fragmentOf(appSignInRequestOf(hash), needsCode),
      replace: true,
    });
  if (hydrated && waitsForCode(hash))
    return (
      <TotpStep
        finishSignIn={identity.finishSignIn}
        onSignedIn={() => {
          onSignedIn();
          showStep(false);
        }}
        onExpired={() => {
          showSignIn("codeExpired");
          showStep(false);
        }}
        onBack={() => {
          showSignIn(null);
          showStep(false);
        }}
      />
    );
  return (
    <SignIn
      signIn={identity.signIn}
      listProviders={identity.listSignInProviders}
      signInMethods={identity.signInMethods}
      requestSignInLink={identity.requestSignInLink}
      signInWithPasskey={identity.signInWithPasskey}
      notice={notice}
      offer={web.offer}
      appSignIn={appSignInOf(onAppSignIn, hydrated, hash)}
      onAccepted={(next) => {
        if (next === "needsCode") showStep(true);
        else onSignedIn();
      }}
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
        onAccepted={({ next, app }) => {
          if (next === "needsCode") showSignIn(null);
          else startSession();
          void navigate({
            to: app === null ? "/" : "/app-sign-in",
            hash: fragmentOf(app, next === "needsCode"),
            replace: true,
          });
        }}
        onRefused={(notice) => {
          showSignIn(notice);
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
    const { hash } = useLocation();
    // The navigation below clears the hash before this route unmounts.
    const [notice] = useState<SignInNotice>(
      hash === "passkey-required" ? "passkeyRequired" : "providerFailed",
    );
    const navigate = useNavigate();
    useEffect(() => {
      showSignIn(notice);
      void navigate({ to: "/", replace: true });
    }, [showSignIn, notice, navigate]);
    return null;
  }),
});

const routeTree = rootRoute.addChildren([
  memberRoute.addChildren([
    libraryRoute.addChildren([
      homeRoute,
      searchRoute,
      recordRoute.addChildren([
        workRoute,
        versionRoute,
        lyricsRoute,
        scoreRoute,
        personRoute,
      ]),
    ]),
    settingsRoute,
    newWorkRoute,
    serviceRoute,
    adminMembersRoute,
    appSignInRoute,
  ]),
  setupPasswordRoute,
  signInLinkRoute,
  signInFailedRoute,
  invitationRoute,
]);

/** The router of a client's screens. The web client and the Tauri App share these routes. */
export const clientRouter = (client: Client) =>
  createRouter({
    routeTree,
    context: client,
    // The router's own format reads `?q=216` as a number and writes the text `216` in quotes.
    parseSearch,
    stringifySearch,
    // The side panel opens by scrolling itself into view and takes the focus once that scroll ends. Restoring its scroll
    // position would skip the scroll, and the panel would never take the focus.
    scrollRestoration: ({
      location,
    }: {
      readonly location: { readonly state: { readonly panel?: number } };
    }) => location.state.panel === undefined,
  });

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
