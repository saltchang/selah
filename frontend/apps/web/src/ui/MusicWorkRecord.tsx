import { useLingui } from "@lingui/react";
import type { MusicWork, MusicWorkSummary } from "@selah/core/domain/library";
import type { ReactElement } from "react";
import { linkLabels } from "./linkLabels";
import { creditsTitle } from "./creditLabels";
import { fieldLabels } from "./musicWorkLabels";
import { noText, Prose, RecordTitle, Section } from "./RecordParts";

const messages = {
  versions: /*i18n*/ { id: "library.musicWork.versions", message: "Versions" },
};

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
  return (
    <header className="flex flex-col gap-2">
      <RecordTitle title={work.title} takesFocus={takesFocus} />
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
  credits,
  versions,
  links,
  takesFocus,
}: Readonly<{
  work: MusicWorkSummary;
  /** Null when only the copy on the device is at hand, which has no details. */
  details: MusicWork | null;
  credits: Readonly<ReactElement>;
  versions: Readonly<ReactElement>;
  /** The sections of the themes, scripture references and related works, which the copy on the device lacks. */
  links: Readonly<ReactElement>;
  /** True after an edit, whose form had the focus. */
  takesFocus: boolean;
}>) {
  const { _ } = useLingui();
  const empty = details === null ? noText.needsConnection : noText.missing;
  return (
    <article className="flex flex-col gap-8 p-6">
      <Header work={work} details={details} takesFocus={takesFocus} />
      {details === null ? (
        <Prose label={creditsTitle} text={null} empty={empty} />
      ) : (
        credits
      )}
      <Section title={_(messages.versions)}>{versions}</Section>
      {details === null
        ? Object.values(linkLabels).map((label) => (
            <Prose key={label.id} label={label} text={null} empty={empty} />
          ))
        : links}
      <Prose
        label={fieldLabels.background}
        text={details?.background ?? null}
        empty={empty}
      />
      <Prose
        label={fieldLabels.interpretation}
        text={details?.interpretation ?? null}
        empty={empty}
      />
    </article>
  );
}
