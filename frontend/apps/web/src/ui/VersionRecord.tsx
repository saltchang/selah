import { useLingui } from "@lingui/react";
import { isReadable, type ScoreFile } from "@selah/core/domain/scoreFile";
import type { VersionField, VersionOfWork } from "@selah/core/domain/version";
import { Badge } from "@selah/ui/Badge";
import { Button } from "@selah/ui/Button";
import { Link } from "@selah/ui/Link";
import { SectionHeading } from "@selah/ui/SectionHeading";
import { StateView } from "@selah/ui/StateView";
import { useState, type ReactElement } from "react";
import { creditsTitle } from "./creditLabels";
import { LyricsSection } from "./Lyrics";
import { useRecordLink } from "./recordLink";
import { noText, Prose, RecordTitle, Section } from "./RecordParts";
import { ScoreReader, scoreTypeNames, type ReadScoreFile } from "./ScoreFiles";
import {
  keyName,
  kindNames,
  languageName,
  notFilledIn,
  versionLabels,
} from "./versionLabels";

const messages = {
  lyricsOnly: /*i18n*/ {
    id: "library.version.lyricsOnly",
    message: "Lyrics only",
  },
  scores: /*i18n*/ { id: "library.version.scores", message: "Scores" },
  noScores: /*i18n*/ {
    id: "library.scoreFiles.none",
    message: "No score files yet.",
  },
  open: /*i18n*/ { id: "library.version.openScore", message: "Open score" },
  openType: /*i18n*/ {
    id: "library.version.openScoreOfType",
    message: "Open score: {type}",
  },
};

function Fact({
  field,
  value,
  isMusic = false,
}: Readonly<{
  field: VersionField;
  value: string | number | null;
  /** Shows the value large, for what a member needs to play the version. */
  isMusic?: boolean;
}>) {
  const { _ } = useLingui();
  const look = isMusic ? "font-mono text-fs-2xl" : "text-fs-md";
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-fs-xs text-ink-mute">{_(versionLabels[field])}</dt>
      {value === null ? (
        <dd className="text-fs-md text-ink-mute">{_(notFilledIn)}</dd>
      ) : (
        <dd className={look}>{value}</dd>
      )}
    </div>
  );
}

function Scores({
  files,
  read,
}: Readonly<{ files: readonly ScoreFile[]; read: ReadScoreFile }>) {
  const { _ } = useLingui();
  const [open, setOpen] = useState<ScoreFile | null>(null);
  if (files.length === 0)
    return (
      <StateView state="empty" variant="row" title={_(messages.noScores)} />
    );
  return (
    <div className="flex flex-col gap-4">
      <ul className="flex flex-col divide-y divide-line border-y border-line">
        {files.map((file) => {
          const type = _(scoreTypeNames[file.scoreType]);
          return (
            <li key={file.id} className="flex items-center gap-3 py-3">
              <span className="flex-1 text-fs-md">{type}</span>
              <Badge>{file.format.toUpperCase()}</Badge>
              {isReadable(file) ? (
                <Button
                  variant="secondary"
                  aria-label={_({ ...messages.openType, values: { type } })}
                  onPress={() => setOpen(file)}
                >
                  {_(messages.open)}
                </Button>
              ) : null}
            </li>
          );
        })}
      </ul>
      {open && <ScoreReader key={open.id} file={open} read={read} />}
    </div>
  );
}

function Lyrics({
  version: { id, language, lyrics },
}: Readonly<Pick<VersionOfWork, "version">>) {
  const { _ } = useLingui();
  const link = useRecordLink();
  const title = _(versionLabels.lyrics);
  if (lyrics.length === 0)
    return (
      <Section title={title}>
        <StateView
          state="empty"
          variant="row"
          title={_({ ...noText.missing, values: { field: title } })}
        />
      </Section>
    );
  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-3">
        <SectionHeading title={title} size="label" />
        <Link
          variant="plain"
          href={`/versions/${id}/lyrics`}
          routerOptions={link}
        >
          {_(messages.lyricsOnly)}
        </Link>
      </div>
      <div lang={language ?? undefined} className="wrap-anywhere">
        {lyrics.map((section, index) => (
          // A section has no id, and two sections can have the same label.
          <LyricsSection key={index} section={section} size="page" />
        ))}
      </div>
    </section>
  );
}

/** The record of a version. */
export function VersionRecord({
  found: { work, version },
  credits,
  read,
  takesFocus,
}: Readonly<{
  found: VersionOfWork;
  /** Null when only the copy on the device is at hand, which has no credits. */
  credits: Readonly<ReactElement> | null;
  read: ReadScoreFile;
  /** True after an edit, whose form had the focus. */
  takesFocus: boolean;
}>) {
  const { _, i18n } = useLingui();
  const { key, language } = version;
  return (
    <article className="flex flex-col gap-8 p-6">
      <header className="flex flex-col gap-4">
        <RecordTitle title={work.title} takesFocus={takesFocus} />
        <dl className="flex flex-wrap gap-x-6 gap-y-4">
          <Fact field="key" value={key && keyName(key)} isMusic />
          <Fact field="timeSignature" value={version.timeSignature} isMusic />
          <Fact field="bpm" value={version.bpm} isMusic />
        </dl>
        <dl className="grid grid-cols-2 gap-4 border-t border-line pt-4 sm:grid-cols-3">
          <Fact field="catalogNumber" value={version.catalogNumber} />
          <Fact field="kind" value={_(kindNames[version.kind])} />
          <Fact
            field="language"
            value={language && languageName(language, i18n)}
          />
        </dl>
      </header>
      {credits ?? (
        <Prose
          label={creditsTitle}
          text={null}
          empty={noText.needsConnection}
        />
      )}
      <Lyrics version={version} />
      <Section title={_(messages.scores)}>
        <Scores files={version.scoreFiles} read={read} />
      </Section>
      <Prose
        label={versionLabels.copyright}
        text={version.copyright}
        empty={noText.missing}
      />
    </article>
  );
}
