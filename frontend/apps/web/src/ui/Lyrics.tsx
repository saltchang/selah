import { useLingui } from "@lingui/react";
import type {
  LyricSection as Section,
  SectionKind,
} from "@selah/core/domain/lyrics";
import {
  LyricSection,
  type LyricSectionProps,
} from "@selah/ui-domain/LyricSection";
import { sectionNames } from "./versionLabels";

const looks: Record<SectionKind, NonNullable<LyricSectionProps["kind"]>> = {
  verse: "verse",
  chorus: "chorus",
  bridge: "bridge",
  tag: "verse",
  intro: "verse",
};

// An empty line has no height, so a no-break space keeps the space between two stanzas.
const linesOf = (text: string) =>
  text.split("\n").map((lyric) => ({ lyric: lyric || "\u00A0" }));

/** One section of the lyrics, named by its label and its type. */
export function LyricsSection({
  section: { kind, label, text },
  size,
}: Readonly<{ section: Section; size: "page" | "score" }>) {
  const { _ } = useLingui();
  return (
    <LyricSection
      label={`${label} · ${_(sectionNames[kind])}`}
      kind={looks[kind]}
      size={size}
      lines={linesOf(text)}
    />
  );
}
