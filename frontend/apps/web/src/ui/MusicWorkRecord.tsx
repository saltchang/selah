import { useLingui } from "@lingui/react";
import type { MusicWork, MusicWorkSummary } from "@selah/core/domain/library";
import type { Version } from "@selah/core/domain/scoreFile";
import { Button } from "@selah/ui/Button";
import { SectionHeading } from "@selah/ui/SectionHeading";
import { StateView } from "@selah/ui/StateView";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, type ReactElement } from "react";
import { reasonOf, type Message } from "./errors";
import { fieldLabels } from "./musicWorkLabels";
import { versionsQuery, type ListVersions } from "./queries";
import { versionName } from "./ScoreFiles";

const messages = {
  versions: /*i18n*/ { id: "library.musicWork.versions", message: "Versions" },
  loadingVersions: /*i18n*/ {
    id: "library.scoreFiles.loading",
    message: "Loading versions…",
  },
  noVersions: /*i18n*/ {
    id: "library.musicWork.noVersions",
    message: "No versions yet.",
  },
  retry: /*i18n*/ { id: "common.retry", message: "Try again" },
  missing: /*i18n*/ {
    id: "library.musicWork.missing",
    message: "No {field} yet.",
  },
  needsConnection: /*i18n*/ {
    id: "library.musicWork.needsConnection",
    message: "{field} needs a connection.",
  },
};

function Section({
  title,
  children,
}: Readonly<{ title: string; children: Readonly<ReactElement> }>) {
  return (
    <section className="flex flex-col gap-2">
      <SectionHeading title={title} size="label" />
      {children}
    </section>
  );
}

/** The catalog numbers of a work's versions. */
export function VersionList({
  versions,
}: Readonly<{ versions: readonly Version[] }>) {
  const { _ } = useLingui();
  if (versions.length === 0)
    return (
      <StateView state="empty" variant="row" title={_(messages.noVersions)} />
    );
  return (
    <ul className="flex flex-col divide-y divide-line border-y border-line">
      {versions.map(({ id, catalogNumber }) => (
        <li key={id} className="py-3 text-fs-md">
          {_({ ...versionName, values: { number: catalogNumber } })}
        </li>
      ))}
    </ul>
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
    <StateView
      state="loading"
      variant="row"
      title={_(messages.loadingVersions)}
    />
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

function Prose({
  field,
  text,
  empty,
}: Readonly<{
  field: "background" | "interpretation";
  text: string | null;
  empty: Message;
}>) {
  const { _ } = useLingui();
  const title = _(fieldLabels[field]);
  return (
    <Section title={title}>
      {text === null ? (
        <StateView
          state="empty"
          variant="row"
          title={_({ ...empty, values: { field: title } })}
        />
      ) : (
        <p className="text-fs-md wrap-anywhere whitespace-pre-line text-ink-soft">
          {text}
        </p>
      )}
    </Section>
  );
}

function Header({
  work,
  details,
  takesFocus,
}: Readonly<{
  work: MusicWorkSummary;
  details: MusicWork | null;
  takesFocus: boolean;
}>) {
  const { _ } = useLingui();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (takesFocus) heading.current?.focus();
  }, [takesFocus]);
  return (
    <header className="flex flex-col gap-2">
      <h1
        ref={heading}
        tabIndex={-1}
        className="text-fs-3xl font-semibold wrap-anywhere outline-offset-2 outline-focus focus-visible:outline-2"
      >
        {work.title}
      </h1>
      {details?.subtitle ? (
        <p className="text-fs-md wrap-anywhere text-ink-soft italic">
          {details.subtitle}
        </p>
      ) : null}
      {details?.year ? (
        <dl className="flex gap-2 text-fs-sm">
          <dt className="text-ink-mute">{_(fieldLabels.year)}</dt>
          <dd>{details.year}</dd>
        </dl>
      ) : null}
    </header>
  );
}

/** The record of a work. */
export function MusicWorkRecord({
  work,
  details,
  versions,
  takesFocus = false,
}: Readonly<{
  work: MusicWorkSummary;
  /** Null when only the copy on the device is at hand, which has no details. */
  details: MusicWork | null;
  versions: Readonly<ReactElement>;
  /** True after an edit, whose form had the focus. */
  takesFocus?: boolean;
}>) {
  const { _ } = useLingui();
  const empty = details === null ? messages.needsConnection : messages.missing;
  const prose = details ?? { background: null, interpretation: null };
  return (
    <article className="flex flex-col gap-8 p-6">
      <Header work={work} details={details} takesFocus={takesFocus} />
      <Section title={_(messages.versions)}>{versions}</Section>
      <Prose field="background" text={prose.background} empty={empty} />
      <Prose field="interpretation" text={prose.interpretation} empty={empty} />
    </article>
  );
}
