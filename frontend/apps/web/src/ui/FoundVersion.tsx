import { useLingui } from "@lingui/react";
import type { SavedMusicWork } from "@selah/core/application/offline";
import type { VersionOfWork } from "@selah/core/domain/version";
import { Breadcrumb, Breadcrumbs } from "@selah/ui/Breadcrumbs";
import { useQuery } from "@tanstack/react-query";
import type { Message } from "./errors";
import type { LibraryActions } from "./MusicWorkList";
import { versionQuery } from "./queries";
import { useRecordLink } from "./recordLink";
import { versionName } from "./versionLabels";
import { useRecord } from "./useRecord";

const messages = {
  library: /*i18n*/ { id: "library.title", message: "Library" },
  version: /*i18n*/ { id: "library.version.name", message: "Version" },
  title: /*i18n*/ {
    id: "library.version.title",
    message: "{title}, catalog number {number}",
  },
};

/** What a screen of one version says while it has none. */
export const versionStates = {
  loading: /*i18n*/ {
    id: "library.version.loading",
    message: "Loading the version…",
  },
  notFound: /*i18n*/ {
    id: "library.version.notFound",
    message: "selah cannot find this version.",
  },
};

/** A version among the works that the device saved. */
export const versionIn = (
  works: readonly SavedMusicWork[],
  id: string,
): VersionOfWork | undefined =>
  works
    .flatMap(({ work, versions }) =>
      versions
        .filter((version) => version.id === id)
        .map((version) => ({ work, version })),
    )
    .at(0);

/** Where the member is: the work, the version, and the screen under the version when there is one. */
export function VersionBreadcrumbs({
  known,
  current,
}: Readonly<{ known: VersionOfWork | null; current?: Message }>) {
  const { _ } = useLingui();
  const link = useRecordLink();
  return (
    <Breadcrumbs>
      <Breadcrumb id="library" href="/search">
        {_(messages.library)}
      </Breadcrumb>
      {known ? (
        <Breadcrumb
          id="work"
          href={`/works/${known.work.id}`}
          routerOptions={link}
        >
          {known.work.title}
        </Breadcrumb>
      ) : null}
      <Breadcrumb
        id="version"
        {...(current && known
          ? { href: `/versions/${known.version.id}`, routerOptions: link }
          : {})}
      >
        {_(
          known
            ? {
                ...versionName,
                values: { number: known.version.catalogNumber },
              }
            : messages.version,
        )}
      </Breadcrumb>
      {current ? <Breadcrumb id="current">{_(current)}</Breadcrumb> : null}
    </Breadcrumbs>
  );
}

/** The version from the server, or its copy on the device, with its name for screen readers. */
export const useVersion = (library: LibraryActions, id: string) => {
  const { _ } = useLingui();
  const found = useRecord(
    useQuery(versionQuery(library.version.get, id)),
    library.offline.works,
    (works) => versionIn(works, id),
  );
  const known = found.details ?? found.saved;
  const title = known
    ? {
        ...messages.title,
        values: {
          title: known.work.title,
          number: known.version.catalogNumber,
        },
      }
    : messages.version;
  return { found, known, title: _(title) };
};
