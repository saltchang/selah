import { useLingui } from "@lingui/react";
import type {
  getMusicWork,
  listMusicWorks,
} from "@selah/core/application/library";
import type { AppErrorKind } from "@selah/core/application/result";
import type { MusicWorkSummary } from "@selah/core/domain/library";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { errors, LoadError } from "./errors";
import {
  CreateMusicWorkForm,
  MusicWorkItem,
  type CreateMusicWork,
  type UpdateMusicWork,
} from "./MusicWork";
import { SavedMusicWorks, type OfflineActions } from "./Offline";
import type { ScoreFileActions } from "./ScoreFiles";

export type ListMusicWorks = ReturnType<typeof listMusicWorks>;
export type GetMusicWork = ReturnType<typeof getMusicWork>;

export interface LibraryActions {
  readonly list: ListMusicWorks;
  readonly get: GetMusicWork;
  readonly create: CreateMusicWork;
  readonly update: UpdateMusicWork;
  readonly scoreFiles: ScoreFileActions;
  readonly offline: OfflineActions;
}

const queryKey = ["music-works"];

const messages = {
  title: /*i18n*/ { id: "library.musicWorks.title", message: "Music works" },
  created: /*i18n*/ {
    id: "library.musicWorks.created",
    message: "Created on this page",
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

const replace =
  (changed: MusicWorkSummary) =>
  (works: readonly MusicWorkSummary[]): readonly MusicWorkSummary[] =>
    works.map((work) => (work.id === changed.id ? changed : work));

type Item = (work: MusicWorkSummary) => ReactNode;

function CreatedWorks({
  works,
  item,
}: {
  readonly works: readonly MusicWorkSummary[];
  readonly item: Item;
}) {
  const { _ } = useLingui();
  if (works.length === 0) return null;
  return (
    <section aria-labelledby="created-music-works">
      <h2 id="created-music-works">{_(messages.created)}</h2>
      <ul>{works.map(item)}</ul>
    </section>
  );
}

function Works({
  works,
  item,
}: {
  readonly works: readonly MusicWorkSummary[];
  readonly item: Item;
}) {
  const { _ } = useLingui();
  if (works.length === 0) return <p>{_(messages.empty)}</p>;
  return <ul>{works.map(item)}</ul>;
}

export function MusicWorkList({
  library,
}: {
  readonly library: LibraryActions;
}) {
  const { _ } = useLingui();
  const queryClient = useQueryClient();
  // The list is in creation order, so a new work is on its last page; this keeps the works created here in sight.
  const [created, setCreated] = useState<readonly MusicWorkSummary[]>([]);
  const query = useInfiniteQuery({
    queryKey,
    queryFn: async ({ pageParam }: Readonly<{ pageParam: string | null }>) => {
      const result = await library.list(pageParam);
      if (!result.ok) throw new LoadError(result.error);
      return result.value;
    },
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
  });
  const works = query.data?.pages.flatMap((page) => page.items);
  const canRetry = query.isError && !works;
  const canLoadMore = query.hasNextPage || canRetry;
  const refresh = () => void queryClient.invalidateQueries({ queryKey });
  const onChanged = (work: MusicWorkSummary) => {
    setCreated(replace(work));
    refresh();
  };
  const onStale = async (id: string): Promise<AppErrorKind | null> => {
    refresh();
    if (!created.some((work) => work.id === id)) return null;
    const result = await library.get(id);
    if (!result.ok) return result.error.kind;
    setCreated(replace(result.value));
    return null;
  };
  const item: Item = (work) => (
    <MusicWorkItem
      key={work.id}
      work={work}
      update={library.update}
      scoreFiles={library.scoreFiles}
      save={library.offline.save}
      onChanged={onChanged}
      onStale={() => onStale(work.id)}
    />
  );

  return (
    <>
      <h1>{_(messages.title)}</h1>
      <SavedMusicWorks offline={library.offline} />
      <CreateMusicWorkForm
        create={library.create}
        onCreated={(work) => {
          setCreated((works) => [work, ...works]);
          refresh();
        }}
      />
      <CreatedWorks works={created} item={item} />
      {query.isLoading && <p>{_(messages.loading)}</p>}
      {query.error instanceof LoadError && (
        <p role="alert">{_(errors[query.error.appError.kind])}</p>
      )}
      {works && <Works works={works} item={item} />}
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
