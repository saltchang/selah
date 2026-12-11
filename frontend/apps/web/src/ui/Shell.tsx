import { I18nProvider } from "@lingui/react";
import { i18n } from "@selah/i18n";
import {
  QueryCache,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import { useState, type ReactElement } from "react";
import { LoadError } from "./errors";
import { LocalePicker } from "./LocalePicker";

const kindOf = (error: Readonly<Error>) =>
  error instanceof LoadError ? error.appError.kind : null;

/** The page frame of a client. It calls `onUnauthenticated` when a query finds no signed-in member. */
export function Shell({
  onUnauthenticated,
  actions,
  children,
}: {
  readonly onUnauthenticated: () => void;
  readonly actions: Readonly<ReactElement> | null;
  readonly children: Readonly<ReactElement>;
}) {
  // The list shows a retry button, so a failed request is not retried behind the member's back.
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { retry: false } },
        queryCache: new QueryCache({
          onError: (error: Readonly<Error>) => {
            const kind = kindOf(error);
            if (kind === "unauthenticated" || kind === "sessionRevoked")
              onUnauthenticated();
          },
        }),
      }),
  );

  return (
    <I18nProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <header>
          <p>selah</p>
          <LocalePicker />
          {actions}
        </header>
        <main>{children}</main>
      </QueryClientProvider>
    </I18nProvider>
  );
}
