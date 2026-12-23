import { useLingui } from "@lingui/react";
import {
  groupedVersions,
  type Version,
  type VersionGroup,
  type VersionKind,
} from "@selah/core/domain/version";
import { Button } from "@selah/ui/Button";
import { Link } from "@selah/ui/Link";
import { SectionHeading } from "@selah/ui/SectionHeading";
import { StateView } from "@selah/ui/StateView";
import { Thumbnail } from "@selah/ui/Thumbnail";
import { useQuery } from "@tanstack/react-query";
import type { ReactElement } from "react";
import { reasonOf, type Message } from "./errors";
import { versionsQuery, type ListVersions } from "./queries";
import { useRecordLink, type RecordLink } from "./recordLink";
import { versionName } from "./ScoreFiles";
import { keyName, kindNames, languageName } from "./versionLabels";

const messages = {
  loading: /*i18n*/ {
    id: "library.scoreFiles.loading",
    message: "Loading versions…",
  },
  none: /*i18n*/ {
    id: "library.musicWork.noVersions",
    message: "No versions yet.",
  },
  count: /*i18n*/ {
    id: "library.musicWorks.versions",
    message: "{count, plural, one {# version} other {# versions}}",
  },
  retry: /*i18n*/ { id: "common.retry", message: "Try again" },
};

const groupNames: Record<VersionGroup, Message> = {
  language: /*i18n*/ {
    id: "library.versionGroup.language",
    message: "Language versions",
  },
  arrangement: /*i18n*/ {
    id: "library.versionGroup.arrangement",
    message: "Arrangements",
  },
};

const kindMarks: Record<VersionKind, Message> = {
  translation: /*i18n*/ {
    id: "library.versionKind.translationMark",
    message: "T",
  },
  arrangement: /*i18n*/ {
    id: "library.versionKind.arrangementMark",
    message: "A",
  },
  recording: /*i18n*/ {
    id: "library.versionKind.recordingMark",
    message: "R",
  },
};

/** A version in a list, with a link that opens it. */
export function VersionRow({
  version: { id, catalogNumber, kind, language, key },
  link,
  children,
}: Readonly<{
  version: Pick<Version, "id" | "catalogNumber" | "kind" | "language" | "key">;
  link: RecordLink | undefined;
  /** What to show under the version, such as the lyrics that a search found. */
  children?: Readonly<ReactElement> | null;
}>) {
  const { _, i18n } = useLingui();
  const about = [
    _(kindNames[kind]),
    language && languageName(language, i18n),
  ].filter(Boolean);
  return (
    <li className="flex items-center gap-3 py-3">
      <Thumbnail text={_(kindMarks[kind])} />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <Link href={`/versions/${id}`} routerOptions={link}>
          {_({ ...versionName, values: { number: catalogNumber } })}
        </Link>
        <span className="text-fs-xs text-ink-mute">{about.join(" · ")}</span>
        {children}
      </div>
      {key === null ? null : (
        <span className="font-mono text-fs-md">{keyName(key)}</span>
      )}
    </li>
  );
}

/** The versions of a work in the language group and the arrangement group. */
export function VersionList({
  versions,
}: Readonly<{ versions: readonly Version[] }>) {
  const { _ } = useLingui();
  const link = useRecordLink();
  if (versions.length === 0)
    return <StateView state="empty" variant="row" title={_(messages.none)} />;
  return (
    <div className="flex flex-col gap-6">
      {groupedVersions(versions).map(({ group, versions: grouped }) => (
        <section
          key={group}
          aria-label={_(groupNames[group])}
          className="flex flex-col gap-2"
        >
          <div className="flex items-baseline justify-between gap-3">
            <SectionHeading title={_(groupNames[group])} level={3} />
            <span className="text-fs-xs text-ink-mute">
              {_({ ...messages.count, values: { count: grouped.length } })}
            </span>
          </div>
          <ul className="flex flex-col divide-y divide-line border-y border-line">
            {grouped.map((version) => (
              <VersionRow key={version.id} version={version} link={link} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** The versions of a work, read from the server. */
export function ServerVersions({
  musicWorkId,
  versions,
}: Readonly<{
  musicWorkId: string;
  versions: ListVersions;
}>) {
  const { _ } = useLingui();
  const { data, error, refetch } = useQuery(
    versionsQuery(versions, musicWorkId),
  );
  if (data !== undefined) return <VersionList versions={data} />;
  return error === null ? (
    <StateView state="loading" variant="row" title={_(messages.loading)} />
  ) : (
    <StateView
      state="error"
      variant="row"
      title={_(reasonOf(error))}
      action={
        <Button variant="secondary" onPress={() => void refetch()}>
          {_(messages.retry)}
        </Button>
      }
    />
  );
}
