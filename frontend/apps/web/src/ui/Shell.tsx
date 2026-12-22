import { I18nProvider } from "@lingui/react";
import { i18n } from "@selah/i18n";
import {
  QueryCache,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import { AppShell } from "@selah/ui/AppShell";
import { Logo } from "@selah/ui-domain/Logo";
import { useState, type ReactElement } from "react";
import { endsSession, LoadError } from "./errors";
import { LocalePicker } from "./LocalePicker";

const kindOf = (error: Readonly<Error>) =>
  error instanceof LoadError ? error.appError.kind : null;

/** The page frame of a client. It calls `onUnauthenticated` when a query finds no signed-in member. */
export function Shell({
  onUnauthenticated,
  actions,
  isManagePage = false,
  children,
}: {
  readonly onUnauthenticated: () => void;
  readonly actions: Readonly<ReactElement> | null;
  /** True where a ManageLayout fills the page, so the frame has no top bar, padding or footer. */
  readonly isManagePage?: boolean;
  readonly children: Readonly<ReactElement>;
}) {
  // The list shows a retry button, so a failed request is not retried behind the member's back.
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { retry: false } },
        queryCache: new QueryCache({
          onError: (error: Readonly<Error>) => {
            if (endsSession(kindOf(error))) onUnauthenticated();
          },
        }),
      }),
  );

  return (
    <I18nProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        {isManagePage ? (
          <AppShell>{children}</AppShell>
        ) : (
          <AppShell logo={<Logo />} actions={actions ?? undefined}>
            <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-5 pt-4 pb-10 md:px-9 xl:px-14">
              {children}
            </main>
            <footer className="mx-auto w-full max-w-3xl px-5 pb-8 md:px-9 xl:px-14">
              <LocalePicker />
            </footer>
          </AppShell>
        )}
      </QueryClientProvider>
    </I18nProvider>
  );
}
