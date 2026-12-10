import { I18nProvider } from "@lingui/react";
import { i18n } from "@selah/i18n";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { LocalePicker } from "./LocalePicker";
import { MusicWorkList, type ListMusicWorks } from "./MusicWorkList";

export function App({
  listMusicWorks,
}: {
  readonly listMusicWorks: ListMusicWorks;
}) {
  // The list shows a retry button, so a failed request is not retried behind the member's back.
  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  );
  return (
    <I18nProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <header>
          <p>selah</p>
          <LocalePicker />
        </header>
        <main>
          <MusicWorkList list={listMusicWorks} />
        </main>
      </QueryClientProvider>
    </I18nProvider>
  );
}
