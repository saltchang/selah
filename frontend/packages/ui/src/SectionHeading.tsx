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
  /**
   * - `title`: larger than the text of the section.
   * - `label`: the title looks like an eyebrow, for a section whose content is what the member looks for.
   * @default 'title'
   */
  size?: "title" | "label";
}>;

export function SectionHeading({
  title,
  eyebrow,
  level = 2,
  size = "title",
}: SectionHeadingProps) {
  return (
    <div className="selah-section-heading">
      {eyebrow === undefined ? null : (
        <p className="selah-section-heading-eyebrow">{eyebrow}</p>
      )}
      <Heading
        level={level}
        className="selah-section-heading-title"
        data-size={size}
      >
        {title}
      </Heading>
    </div>
  );
}
