export type HighlightProps = Readonly<{
  text: string;
  /** The text to mark. Every match, without regard to case, is marked. */
  match: string;
}>;

const escaped = (text: string): string =>
  text.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");

// A span adds no role, so a screen reader reads the text as it reads it without the marks; <mark> may be announced.
export function Highlight({ text, match }: HighlightProps) {
  if (match === "") return text;
  return text
    .split(new RegExp(`(${escaped(match)})`, "giu"))
    .map((part, index) =>
      index % 2 === 0 ? (
        part
      ) : (
        <span
          key={index}
          className="font-semibold text-ink underline decoration-hit decoration-2 underline-offset-4"
        >
          {part}
        </span>
      ),
    );
}
