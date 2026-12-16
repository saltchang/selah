import { useId } from "react";
import { Group } from "react-aria-components";
import { tv } from "tailwind-variants";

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
   * - `service`: in service mode, centered in large type.
   * @default 'page'
   */
  size?: "page" | "service";
}>;

const section = tv({
  slots: {
    root: "py-4 font-sans",
    label: "mb-2 text-fs-3xs font-medium tracking-widest uppercase",
    chords: "font-mono font-medium tracking-wide whitespace-pre text-gold-text",
    lyric: "tracking-wide text-ink",
  },
  variants: {
    kind: {
      verse: { label: "text-gold-text" },
      chorus: { label: "text-ink", lyric: "font-medium" },
      bridge: { label: "text-ink-soft italic", lyric: "text-ink-soft italic" },
    },
    size: {
      page: { chords: "text-fs-sm", lyric: "text-fs-lg leading-loose" },
      service: {
        root: "text-center",
        label: "mb-4 text-fs-2xs",
        chords: "text-fs-xl",
        lyric: "text-fs-display leading-normal",
      },
    },
  },
  compoundVariants: [
    { kind: "chorus", size: "service", class: { lyric: "text-gold-text" } },
  ],
  defaultVariants: { kind: "verse", size: "page" },
});

/** A section of lyrics, such as a verse or the chorus: its label and its lines, with chords above them when given. */
export function LyricSection({ label, lines, kind, size }: LyricSectionProps) {
  const id = useId();
  const styles = section({ kind, size });
  return (
    <Group aria-labelledby={id} className={styles.root()}>
      <p id={id} className={styles.label()}>
        {label}
      </p>
      {lines.map(({ lyric, chords }, index) => (
        // The lines of a section have no id, and the same line can appear twice.
        <p key={index}>
          {chords === undefined ? null : (
            <span className={`block ${styles.chords()}`}>{chords}</span>
          )}
          <span className={`block ${styles.lyric()}`}>{lyric}</span>
        </p>
      ))}
    </Group>
  );
}
