import type { currentRole } from "@selah/core/application/identity";
import type {
  WorkLinkReader,
  WorkLinkWriter,
} from "@selah/core/application/link";
import type {
  getMusicWork,
  listMusicWorks,
} from "@selah/core/application/library";
import type { SavedMusicWork } from "@selah/core/application/offline";
import type { PersonGateway } from "@selah/core/application/person";
import type { Result } from "@selah/core/application/result";
import type { listVersions } from "@selah/core/application/scoreFile";
import type {
  searchLibrary,
  SearchReader,
  suggestMatches,
} from "@selah/core/application/search";
import type { getVersion } from "@selah/core/application/version";
import type { CreditTarget } from "@selah/core/domain/person";
import {
  canChangeMusicWorks,
  canDeleteMusicWorks,
} from "@selah/core/domain/role";
import {
  queryOptions,
  skipToken,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { isKind, LoadError } from "./errors";

export type ListMusicWorks = ReturnType<typeof listMusicWorks>;
export type GetMusicWork = ReturnType<typeof getMusicWork>;
export type GetVersion = ReturnType<typeof getVersion>;
export type CurrentRole = ReturnType<typeof currentRole>;
export type SearchLibrary = ReturnType<typeof searchLibrary>;
export type SuggestMatches = ReturnType<typeof suggestMatches>;
export type LoadSearchFilters = SearchReader["filters"];
export type ListVersions = ReturnType<typeof listVersions>;
export type WorkLinkActions = WorkLinkReader & WorkLinkWriter;

/** What a section of a work needs to show and change its links. */
export type LinksOfWork = Readonly<{
  workId: string;
  links: WorkLinkActions;
  canChange: boolean;
}>;

/** The value of a result. It throws a `LoadError`, which a query keeps as its error. */
export const loaded = async <T>(
  result: Readonly<Promise<Result<T>>>,
): Promise<T> => {
  const settled = await result;
  if (!settled.ok) throw new LoadError(settled.error);
  return settled.value;
};

export const musicWorksKey = ["music-works"];

export const searchKey = ["search"];

export const searchFiltersQuery = (load: LoadSearchFilters) =>
  queryOptions({
    queryKey: [...searchKey, "filters"],
    queryFn: () => loaded(load()),
  });

/** The themes, scripture references and related works of every work, which one change can touch at once. */
export const workLinksKey = ["work-links"];

export const musicWorkKey = (id: string) => ["music-work", id];

export const musicWorkQuery = (get: GetMusicWork, id: string) =>
  queryOptions({
    queryKey: musicWorkKey(id),
    queryFn: () => loaded(get(id)),
  });

/** Every version that a screen of one version read. */
export const versionRecordsKey = ["version"];

export const versionKey = (id: string) => [...versionRecordsKey, id];

export const versionQuery = (get: GetVersion, id: string) =>
  queryOptions({
    queryKey: versionKey(id),
    queryFn: () => loaded(get(id)),
  });

export const versionsKey = ["versions"];

export const versionsQuery = (
  versions: ListVersions,
  musicWorkId: string,
  source: "server" | "device" = "server",
) =>
  queryOptions({
    queryKey: [...versionsKey, source, musicWorkId],
    queryFn: () => loaded(versions(musicWorkId)),
  });

export const peopleKey = ["people"];

/** The people whose name has the text. It reads nothing without a text. */
export const peopleQuery = (find: PersonGateway["find"], text: string | null) =>
  queryOptions({
    queryKey: [...peopleKey, text],
    queryFn: text === null ? skipToken : () => loaded(find(text)),
  });

export const personKey = (id: string) => ["person", id];

export const personQuery = (get: PersonGateway["get"], id: string) =>
  queryOptions({
    queryKey: personKey(id),
    queryFn: () => loaded(get(id)),
  });

/** The credits of every person, which name works and versions. */
export const peopleCreditsKey = ["person-credits"];

export const personCreditsKey = (id: string) => [...peopleCreditsKey, id];

export const creditsKey = ["credits"];

export const creditsQuery = (
  credits: PersonGateway["credits"],
  target: CreditTarget,
) =>
  queryOptions({
    queryKey: [...creditsKey, target.kind, target.id],
    queryFn: () => loaded(credits(target)),
  });

export const savedMusicWorksQuery = (
  works: () => Promise<Result<readonly SavedMusicWork[]>>,
) =>
  queryOptions({
    queryKey: ["saved-music-works"],
    // Drops the list once no screen shows it, so it never shows works that sign-out deleted from the device.
    gcTime: 0,
    queryFn: () => loaded(works()),
  });

export const recentVersionsKey = ["recent-versions"];

/** The role of the signed-in member. */
export const useRole = (role: CurrentRole) =>
  useQuery({ queryKey: ["role"], queryFn: () => loaded(role()) });

/** Whether the member may create and change works. False until the server answers. */
export const useCanChangeMusicWorks = (role: CurrentRole): boolean => {
  const { data, error } = useRole(role);
  // A server that is older than the App has no operation for the role, and refuses a change that the role forbids.
  if (isKind(error, "notFound")) return true;
  return data !== undefined && canChangeMusicWorks(data);
};

/** Whether the member may delete works and versions. False until the server answers. */
export const useCanDeleteMusicWorks = (role: CurrentRole): boolean => {
  const { data } = useRole(role);
  return data !== undefined && canDeleteMusicWorks(data);
};

/** Reads everything again that failed, such as the work and the role after the server could not be reached. */
export const useRetry = () => {
  const queryClient = useQueryClient();
  return () =>
    void queryClient.refetchQueries({
      predicate: ({
        state,
      }: Readonly<{ state: Readonly<{ status: string }> }>) =>
        state.status === "error",
    });
};
