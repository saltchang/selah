import { useLingui } from "@lingui/react";
import type { OfflineStorage } from "@selah/core/application/offline";
import type {
  listRecentVersions,
  RecentVersionGateway,
} from "@selah/core/application/recentVersion";
import type { RecentVersion } from "@selah/core/domain/recentVersion";
import { Badge } from "@selah/ui/Badge";
import { Button } from "@selah/ui/Button";
import { Link } from "@selah/ui/Link";
import { SectionHeading } from "@selah/ui/SectionHeading";
import { StateView } from "@selah/ui/StateView";
import { Thumbnail } from "@selah/ui/Thumbnail";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { isKind, reasonOf } from "./errors";
import type { OfflineActions } from "./Offline";
import {
  loaded,
  recentVersionsKey,
  savedMusicWorksQuery,
  useRetry,
} from "./queries";
import { inPanel } from "./recordLink";
import { useOnline } from "./useOnline";
import { aboutVersion, keyName, kindMarks, versionName } from "./versionLabels";

export interface RecentVersionActions {
  readonly list: ReturnType<typeof listRecentVersions>;
  readonly record: RecentVersionGateway["record"];
  /** Deletes the copy on the device, which the next member of the device must not see. */
  readonly forget: OfflineStorage<unknown>["forgetRecentVersions"];
}

const messages = {
  title: /*i18n*/ { id: "home.recent.title", message: "Recently opened" },
  loading: /*i18n*/ {
    id: "home.recent.loading",
    message: "Loading the versions you opened…",
  },
  empty: /*i18n*/ {
    id: "home.recent.empty",
    message: "You have not opened a version yet",
  },
  emptyHint: /*i18n*/ {
    id: "home.recent.emptyHint",
    message: "The versions that you open on any device show here.",
  },
  needsConnection: /*i18n*/ {
    id: "home.recent.needsConnection",
    message: "Needs a connection",
  },
  retry: /*i18n*/ { id: "common.retry", message: "Try again" },
};

/** Records on the server that the member opened the version, once the server has sent it. */
export const useRecordOpened = (
  { record }: Pick<RecentVersionActions, "record">,
  id: string,
  isLoaded: boolean,
): void => {
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!isLoaded) return;
    // A version opens the same when the server does not record it.
    void record(id).then((result) =>
      result.ok
        ? queryClient.invalidateQueries({ queryKey: recentVersionsKey })
        : undefined,
    );
  }, [record, id, isLoaded, queryClient]);
};

function RecentVersionRow({
  recent: { work, version },
  isAvailable,
}: Readonly<{ recent: RecentVersion; isAvailable: boolean }>) {
  const { _, i18n } = useLingui();
  const number = { number: version.catalogNumber };
  return (
    <li className="flex items-center gap-3 py-3">
      <Thumbnail text={_(kindMarks[version.kind])} />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="wrap-anywhere">
          <Link href={`/versions/${version.id}`} routerOptions={inPanel(1)}>
            {work.title}
          </Link>
        </span>
        <span className="text-fs-xs text-ink-mute">
          {`${_({ ...versionName, values: number })} · ${aboutVersion(version, i18n)}`}
        </span>
      </div>
      {isAvailable ? null : <Badge>{_(messages.needsConnection)}</Badge>}
      {version.key === null ? null : (
        <span className="font-mono text-fs-md">{keyName(version.key)}</span>
      )}
    </li>
  );
}

function RecentVersionList({
  versions,
  isAvailable,
}: Readonly<{
  versions: readonly RecentVersion[];
  isAvailable: (id: string) => boolean;
}>) {
  const { _ } = useLingui();
  if (versions.length === 0)
    return (
      <StateView
        state="empty"
        title={_(messages.empty)}
        description={_(messages.emptyHint)}
      />
    );
  return (
    <ul className="flex flex-col divide-y divide-line border-y border-line">
      {versions.map((recent) => (
        <RecentVersionRow
          key={recent.version.id}
          recent={recent}
          isAvailable={isAvailable(recent.version.id)}
        />
      ))}
    </ul>
  );
}

/** The versions that the member opened on any device, from the last one. */
export function RecentVersions({
  list,
  works,
}: Readonly<{
  list: RecentVersionActions["list"];
  works: OfflineActions["works"];
}>) {
  const { _ } = useLingui();
  const online = useOnline();
  const retry = useRetry();
  const { data, error, isFetching } = useQuery({
    queryKey: recentVersionsKey,
    queryFn: () => loaded(list()),
  });
  const saved = useQuery(savedMusicWorksQuery(works));
  // A server that is older than the App keeps no list.
  if (isKind(error, "notFound")) return null;
  const isOffline = !online || data?.isCopy === true;
  const savedIds = new Set(
    saved.data?.flatMap(({ versions }) => versions.map(({ id }) => id)),
  );
  return (
    <section aria-label={_(messages.title)} className="flex flex-col gap-3">
      <SectionHeading title={_(messages.title)} />
      {data === undefined && error === null ? (
        <StateView state="loading" title={_(messages.loading)} />
      ) : null}
      {data === undefined && error !== null ? (
        <StateView
          state="error"
          title={_(reasonOf(error))}
          action={
            <Button variant="secondary" isDisabled={isFetching} onPress={retry}>
              {_(messages.retry)}
            </Button>
          }
        />
      ) : null}
      {data === undefined ? null : (
        <RecentVersionList
          versions={data.versions}
          isAvailable={(id) => !isOffline || savedIds.has(id)}
        />
      )}
    </section>
  );
}
