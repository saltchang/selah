import { useLingui } from "@lingui/react";
import type { PersonGateway } from "@selah/core/application/person";
import type {
  createVersion,
  deleteVersion,
  updateVersion,
} from "@selah/core/application/version";
import type { MusicWorkSummary } from "@selah/core/domain/library";
import { Button } from "@selah/ui/Button";
import { Link } from "@selah/ui/Link";
import { SectionHeading } from "@selah/ui/SectionHeading";
import { StateView } from "@selah/ui/StateView";
import { useInfiniteQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { errors, LoadError } from "./errors";
import {
  MusicWorkItem,
  type CreateMusicWork,
  type RemoveMusicWork,
  type UpdateMusicWork,
} from "./MusicWork";
import { newWorkTitle } from "./musicWorkLabels";
import type { OfflineActions } from "./Offline";
import {
  loaded,
  musicWorksKey,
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
import type { RecentVersionActions } from "./RecentVersions";

type CreateVersion = ReturnType<typeof createVersion>;
type RemoveVersion = ReturnType<typeof deleteVersion>;
type UpdateVersion = ReturnType<typeof updateVersion>;

export interface LibraryActions {
  readonly list: ListMusicWorks;
  readonly search: SearchLibrary;
  readonly suggest: SuggestMatches;
  readonly searchFilters: LoadSearchFilters;
  readonly get: GetMusicWork;
  readonly create: CreateMusicWork;
  readonly update: UpdateMusicWork;
  readonly remove: RemoveMusicWork;
  readonly version: {
    readonly get: GetVersion;
    readonly create: CreateVersion;
    readonly update: UpdateVersion;
    readonly remove: RemoveVersion;
  };
  /** The themes, scripture references and related works. */
  readonly links: WorkLinkActions;
  readonly people: PersonGateway;
  /** The role of the signed-in member. */
  readonly role: CurrentRole;
  readonly scoreFiles: ScoreFileActions;
  readonly offline: OfflineActions;
  readonly recentVersions: RecentVersionActions;
}

const messages = {
  title: /*i18n*/ { id: "library.musicWorks.title", message: "Music works" },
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

/** Every work of the library, a page at a time. */
export function MusicWorkList({
  library,
}: {
  readonly library: LibraryActions;
}) {
  const { _ } = useLingui();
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
      role={library.role}
      scoreFiles={library.scoreFiles}
      offline={library.offline}
    />
  );

  return (
    <section aria-label={_(messages.title)} className="flex flex-col gap-6">
      <SectionHeading title={_(messages.title)} />
      {canChange && (
        <div>
          <Link variant="plain" href="/works/new">
            {_(newWorkTitle)}
          </Link>
        </div>
      )}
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
    </section>
  );
}
