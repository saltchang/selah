import { useLingui } from "@lingui/react";
import type { listMusicWorks } from "@selah/core/application/library";
import type { AppError, AppErrorKind } from "@selah/core/application/result";
import type { MusicWorkSummary } from "@selah/core/domain/library";
import { useInfiniteQuery } from "@tanstack/react-query";

export type ListMusicWorks = ReturnType<typeof listMusicWorks>;

class LoadError extends Error {
  constructor(readonly appError: AppError) {
    super(appError.kind);
  }
}

const messages = {
  title: /*i18n*/ { id: "library.musicWorks.title", message: "Music works" },
  versions: /*i18n*/ {
    id: "library.musicWorks.versions",
    message: "{count, plural, one {# version} other {# versions}}",
  },
  loading: /*i18n*/ {
    id: "library.musicWorks.loading",
    message: "Loading music works…",
  },
  empty: /*i18n*/ {
    id: "library.musicWorks.empty",
    message: "No music works yet.",
  },
  loadMore: /*i18n*/ {
    id: "library.musicWorks.loadMore",
    message: "Load more",
  },
  retry: /*i18n*/ { id: "common.retry", message: "Try again" },
};

const errors: Record<AppErrorKind, { id: string; message: string }> = {
  invalid: /*i18n*/ {
    id: "error.invalid",
    message: "The request was not valid.",
  },
  unavailable: /*i18n*/ {
    id: "error.unavailable",
    message: "selah cannot be reached. Check the connection and try again.",
  },
  unexpected: /*i18n*/ {
    id: "error.unexpected",
    message: "Something went wrong on the server.",
  },
};

function Works({ works }: { readonly works: readonly MusicWorkSummary[] }) {
  const { _ } = useLingui();
  if (works.length === 0) return <p>{_(messages.empty)}</p>;
  return (
    <ul>
      {works.map(({ id, title, versionCount }) => (
        <li key={id}>
          {title} ·{" "}
          {_({ ...messages.versions, values: { count: versionCount } })}
        </li>
      ))}
    </ul>
  );
}

export function MusicWorkList({ list }: { readonly list: ListMusicWorks }) {
  const { _ } = useLingui();
  const query = useInfiniteQuery({
    queryKey: ["music-works"],
    queryFn: async ({ pageParam }: Readonly<{ pageParam: string | null }>) => {
      const result = await list(pageParam);
      if (!result.ok) throw new LoadError(result.error);
      return result.value;
    },
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
  });
  const works = query.data?.pages.flatMap((page) => page.items);
  const canRetry = query.isError && !works;
  const canLoadMore = query.hasNextPage || canRetry;

  return (
    <>
      <h1>{_(messages.title)}</h1>
      {query.isLoading && <p>{_(messages.loading)}</p>}
      {query.error instanceof LoadError && (
        <p role="alert">{_(errors[query.error.appError.kind])}</p>
      )}
      {works && <Works works={works} />}
      {canLoadMore && (
        <button
          type="button"
          disabled={query.isFetching}
          onClick={() =>
            void (canRetry ? query.refetch() : query.fetchNextPage())
          }
        >
          {_(canRetry ? messages.retry : messages.loadMore)}
        </button>
      )}
    </>
  );
}
