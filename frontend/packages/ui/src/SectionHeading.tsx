import { Heading } from "react-aria-components";

export type SectionHeadingProps = Readonly<{
  title: string;
  /** A short label above the title, in capital letters for Latin text. */
  eyebrow?: string;
  /**
   * The heading level. Give 2 to a section of a page and 3 to a section inside it.
   * @default 2
   */
  level?: 2 | 3;
}>;

export function SectionHeading({
  title,
  eyebrow,
  level = 2,
}: SectionHeadingProps) {
  return (
    <div className="flex flex-col gap-1.5 font-sans">
      {eyebrow === undefined ? null : (
        <p className="text-fs-3xs leading-none font-medium tracking-widest text-ink-mute uppercase">
          {eyebrow}
        </p>
      )}
      <Heading
        level={level}
        className={
          level === 2
            ? "text-fs-xl font-semibold text-ink"
            : "text-fs-lg font-semibold text-ink"
        }
      >
        {title}
      </Heading>
    </div>
  );
}
