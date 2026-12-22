import { useId } from "react";
import { Group } from "react-aria-components";

export type LyricLine = Readonly<{
  lyric: string;
  /** The chords above the line, spaced with spaces. Leave it out to show the lyrics alone. */
  chords?: string;
}>;

export type LyricSectionProps = Readonly<{
  /** The label of the section, such as 「主歌 1」 or 「副歌」. */
  label: string;
  lines: readonly LyricLine[];
  /**
   * - `verse`: the label in gold.
   * - `chorus`: the label in ink and the lines in a heavier weight.
   * - `bridge`: the lines in italics.
   * @default 'verse'
   */
  kind?: "verse" | "chorus" | "bridge";
  /**
   * - `page`: on the version's page, left aligned.
   * - `score`: on the score page, with centered lines, a label at the start and a line between the sections.
   * - `service`: in service mode, centered in large type.
   * @default 'page'
   */
  size?: "page" | "score" | "service";
  /**
   * The size of the lyrics in service mode, which a zoom menu sets: `md` for a playlist, `lg` for a single version.
   * @default 'md'
   */
  textSize?: "md" | "lg" | "xl";
}>;

/** A section of lyrics, such as a verse or the chorus: its label and its lines, with chords above them when given. */
export function LyricSection({
  label,
  lines,
  kind = "verse",
  size = "page",
  textSize = "md",
}: LyricSectionProps) {
  const id = useId();
  return (
    <Group
      aria-labelledby={id}
      className="selah-lyric-section"
      data-kind={kind}
      data-size={size}
      data-text-size={textSize}
    >
      <p id={id} className="selah-lyric-section-label">
        {label}
      </p>
      {lines.map(({ lyric, chords }, index) => (
        // The lines of a section have no id, and the same line can appear twice.
        <p
          key={index}
          className="selah-lyric-section-line"
          data-chords={chords !== undefined || undefined}
        >
          {chords === undefined ? null : (
            <span className="selah-lyric-section-chords">{chords}</span>
          )}
          <span className="selah-lyric-section-lyric">{lyric}</span>
        </p>
      ))}
    </Group>
  );
}
