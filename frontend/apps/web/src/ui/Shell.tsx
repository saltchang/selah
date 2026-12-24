import { I18nProvider } from "@lingui/react";
import { i18n } from "@selah/i18n";
import {
  onlineManager,
  QueryCache,
  QueryClient,
  QueryClientProvider,
  type QueryObserver,
} from "@tanstack/react-query";
import { AppShell } from "@selah/ui/AppShell";
import { Logo } from "@selah/ui-domain/Logo";
import { useEffect, useState, type ReactElement } from "react";
import { endsSession, kindOf, type Message } from "./errors";
import { LocalePicker } from "./LocalePicker";

/** The main landmark of a page. */
export function PageMain({
  isFilled = false,
  children,
}: Readonly<{ isFilled?: boolean; children: Readonly<ReactElement> }>) {
  return (
    <main
      className={
        isFilled
          ? undefined
          : "mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-5 pt-4 pb-10 md:px-9 xl:px-14"
      }
    >
      {children}
    </main>
  );
}

type Observer = Readonly<Pick<QueryObserver, "shouldFetchOnReconnect">>;

/** Reads the data on view again when the connection comes back. */
const useReconnect = (
  queryClient: Readonly<Pick<QueryClient, "cancelQueries">>,
) => {
  // TanStack Query assumes a connection at the start, so without this a client that opened offline reads nothing again
  // when the connection comes back.
  useEffect(() => onlineManager.setOnline(navigator.onLine), []);
  // TanStack Query would wait for a request sent offline, which still fails, instead of sending it again. A request for
  // the next page goes on, because TanStack Query sends only the pages on view again.
  useEffect(
    () =>
      onlineManager.subscribe((isOnline) => {
        if (!isOnline) return;
        void queryClient.cancelQueries({
          fetchStatus: "fetching",
          predicate: ({
            observers,
            state,
          }: Readonly<{
            observers: readonly Observer[];
            state: Readonly<{
              fetchMeta: Readonly<{ fetchMore?: unknown }> | null;
            }>;
          }>) =>
            !state.fetchMeta?.fetchMore &&
            observers.some((observer) => observer.shouldFetchOnReconnect()),
        });
      }),
    [queryClient],
  );
};

/**
 * The page frame of a client. It calls `onUnauthenticated` when a query finds no signed-in member, and `onMfaRequired`
 * when the member must set up MFA first.
 */
export function Shell({
  onUnauthenticated,
  onMfaRequired,
  actions,
  offlineMessage,
  isRecordPage = false,
  isManagePage = false,
  children,
}: {
  readonly onUnauthenticated: () => void;
  readonly onMfaRequired: () => void;
  readonly actions: Readonly<ReactElement> | null;
  readonly offlineMessage?: Message;
  /** True where a DetailLayout fills the page, so the frame has no top bar, padding or footer. */
  readonly isRecordPage?: boolean;
  /** True where a ManageLayout, which has its own main landmark, fills the page. */
  readonly isManagePage?: boolean;
  readonly children: Readonly<ReactElement>;
}) {
  const isFilled = isRecordPage || isManagePage;
  // The list shows a retry button, so a failed request is not retried behind the member's back.
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            retry: false,
            // Without a connection, a request fails at once instead of waiting, so a screen can show the copy on the device.
            networkMode: "always",
            refetchOnReconnect: true,
          },
        },
        queryCache: new QueryCache({
          onError: (error: Readonly<Error>) => {
            const kind = kindOf(error);
            if (endsSession(kind)) onUnauthenticated();
            if (kind === "mfaRequired") onMfaRequired();
          },
        }),
      }),
  );
  useReconnect(queryClient);

  return (
    <I18nProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <AppShell
          logo={isFilled ? undefined : <Logo />}
          actions={actions ?? undefined}
          offlineMessage={
            offlineMessage &&
            i18n._(offlineMessage.id, undefined, offlineMessage)
          }
        >
          {isManagePage ? (
            children
          ) : (
            <PageMain isFilled={isRecordPage}>{children}</PageMain>
          )}
          {isFilled ? null : (
            <footer className="mx-auto w-full max-w-3xl px-5 pb-8 md:px-9 xl:px-14">
              <LocalePicker />
            </footer>
          )}
        </AppShell>
      </QueryClientProvider>
    </I18nProvider>
  );
}
