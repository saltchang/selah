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
    <div className="selah-section-heading">
      {eyebrow === undefined ? null : (
        <p className="selah-section-heading-eyebrow">{eyebrow}</p>
      )}
      <Heading level={level} className="selah-section-heading-title">
        {title}
      </Heading>
    </div>
  );
}
