import { useLingui } from "@lingui/react";
import type { Page } from "@selah/core/application/library";
import type { Result } from "@selah/core/application/result";
import { Button } from "@selah/ui/Button";
import { SectionHeading } from "@selah/ui/SectionHeading";
import { StateView } from "@selah/ui/StateView";
import { useInfiniteQuery } from "@tanstack/react-query";
import type { ReactElement } from "react";
import { errors, LoadError, type Message } from "./errors";

const messages = {
  loadMore: /*i18n*/ { id: "common.loadMore", message: "Load more" },
  retry: /*i18n*/ { id: "common.retry", message: "Try again" },
};

/** A section that loads a list page by page, with its loading, error and empty states. */
export function PagedSection<Item>({
  title,
  loading,
  empty,
  queryKey,
  load,
  children,
}: Readonly<{
  title: Message;
  loading: Message;
  empty: Message;
  queryKey: readonly string[];
  load: (cursor: string | null) => Promise<Result<Page<Item>>>;
  /** The list. It is not called without items. */
  children: (items: readonly Item[]) => ReactElement;
}>) {
  const { _ } = useLingui();
  const query = useInfiniteQuery({
    queryKey,
    queryFn: async ({ pageParam }: Readonly<{ pageParam: string | null }>) => {
      const result = await load(pageParam);
      if (!result.ok) throw new LoadError(result.error);
      return result.value;
    },
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
  });
  const items = query.data?.pages.flatMap((page) => page.items);
  const retry = (
    <Button
      variant="secondary"
      isDisabled={query.isFetching}
      onPress={() => void query.refetch()}
    >
      {_(messages.retry)}
    </Button>
  );

  return (
    <section aria-label={_(title)} className="flex flex-col gap-4">
      <SectionHeading title={_(title)} />
      {query.isLoading && <StateView state="loading" title={_(loading)} />}
      {query.error instanceof LoadError && (
        <StateView
          state="error"
          title={_(errors[query.error.appError.kind])}
          action={retry}
        />
      )}
      {items?.length === 0 && <StateView state="empty" title={_(empty)} />}
      {items !== undefined && items.length > 0 && children(items)}
      {query.hasNextPage && !query.isError && (
        <div>
          <Button
            variant="secondary"
            isDisabled={query.isFetching}
            onPress={() => void query.fetchNextPage()}
          >
            {_(messages.loadMore)}
          </Button>
        </div>
      )}
    </section>
  );
}
