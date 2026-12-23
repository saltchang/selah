import { useLingui } from "@lingui/react";
import type { PersonGateway } from "@selah/core/application/person";
import type { updateVersion } from "@selah/core/application/version";
import type { MusicWorkSummary } from "@selah/core/domain/library";
import { Button } from "@selah/ui/Button";
import { SectionHeading } from "@selah/ui/SectionHeading";
import { StateView } from "@selah/ui/StateView";
import {
  useInfiniteQuery,
  useQueries,
  useQueryClient,
} from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { errors, LoadError } from "./errors";
import {
  CreateMusicWorkForm,
  MusicWorkItem,
  type CreateMusicWork,
  type UpdateMusicWork,
} from "./MusicWork";
import { SavedMusicWorks, type OfflineActions } from "./Offline";
import { PageTitle } from "./PageTitle";
import {
  loaded,
  musicWorkQuery,
  musicWorksKey,
  searchKey,
  useCanChangeMusicWorks,
  useRetry,
  type CurrentRole,
  type GetMusicWork,
  type GetVersion,
  type ListMusicWorks,
  type LoadSearchFilters,
  type SearchLibrary,
  type SuggestMatches,
  type WorkLinkActions,
} from "./queries";
import type { ScoreFileActions } from "./ScoreFiles";
import { SearchForm } from "./SearchForm";

type UpdateVersion = ReturnType<typeof updateVersion>;

export interface LibraryActions {
  readonly list: ListMusicWorks;
  readonly search: SearchLibrary;
  readonly suggest: SuggestMatches;
  readonly searchFilters: LoadSearchFilters;
  readonly get: GetMusicWork;
  readonly create: CreateMusicWork;
  readonly update: UpdateMusicWork;
  readonly version: {
    readonly get: GetVersion;
    readonly update: UpdateVersion;
  };
  /** The themes, scripture references and related works. */
  readonly links: WorkLinkActions;
  readonly people: PersonGateway;
  /** The role of the signed-in member. */
  readonly role: CurrentRole;
  readonly scoreFiles: ScoreFileActions;
  readonly offline: OfflineActions;
}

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
    <section aria-label={_(messages.created)} className="flex flex-col gap-3">
      <SectionHeading title={_(messages.created)} />
      <ul className="flex flex-col gap-3">{works.map(item)}</ul>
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
  if (works.length === 0)
    return <StateView state="empty" title={_(messages.empty)} />;
  return <ul className="flex flex-col gap-3">{works.map(item)}</ul>;
}

function LoadMore({
  label,
  isPending,
  onPress,
}: Readonly<{ label: string; isPending: boolean; onPress: () => void }>) {
  return (
    <div>
      <Button variant="secondary" isDisabled={isPending} onPress={onPress}>
        {label}
      </Button>
    </div>
  );
}

export default function MusicWorkList({
  library,
  onSearch,
}: {
  readonly library: LibraryActions;
  readonly onSearch: (text: string) => void;
}) {
  const { _ } = useLingui();
  const queryClient = useQueryClient();
  // The list is in creation order, so a new work is on its last page; this keeps the works created here in sight.
  const [created, setCreated] = useState<readonly MusicWorkSummary[]>([]);
  // A work that the member opened since then has its latest title and version count in the cache of its detail page.
  const latest = useQueries({
    queries: created.map((work) => ({
      ...musicWorkQuery(library.get, work.id),
      enabled: false,
    })),
  });
  const canChange = useCanChangeMusicWorks(library.role);
  const query = useInfiniteQuery({
    queryKey: musicWorksKey,
    queryFn: ({ pageParam }: Readonly<{ pageParam: string | null }>) =>
      loaded(library.list(pageParam)),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
  });
  const retry = useRetry();
  const works = query.data?.pages.flatMap((page) => page.items);
  const canRetry = query.isError && !works;
  const canLoadMore = query.hasNextPage || canRetry;
  const item: Item = (work) => (
    <MusicWorkItem
      key={work.id}
      work={work}
      scoreFiles={library.scoreFiles}
      offline={library.offline}
    />
  );

  return (
    <>
      <SearchForm suggest={library.suggest} onSearch={onSearch} />
      <PageTitle>{_(messages.title)}</PageTitle>
      <SavedMusicWorks offline={library.offline} />
      {canChange && (
        <CreateMusicWorkForm
          create={library.create}
          onCreated={(work) => {
            setCreated((works) => [work, ...works]);
            void queryClient.invalidateQueries({ queryKey: musicWorksKey });
            void queryClient.invalidateQueries({ queryKey: searchKey });
          }}
        />
      )}
      <CreatedWorks
        works={created.map((work, index) => latest[index]?.data ?? work)}
        item={item}
      />
      {query.isLoading && (
        <StateView state="loading" title={_(messages.loading)} />
      )}
      {query.error instanceof LoadError && (
        <StateView state="error" title={_(errors[query.error.appError.kind])} />
      )}
      {works && <Works works={works} item={item} />}
      {canLoadMore && (
        <LoadMore
          label={_(canRetry ? messages.retry : messages.loadMore)}
          isPending={query.isFetching}
          onPress={() => (canRetry ? retry() : void query.fetchNextPage())}
        />
      )}
    </>
  );
}
