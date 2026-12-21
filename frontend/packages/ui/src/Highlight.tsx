export type HighlightProps = Readonly<{
  text: string;
  /** The text to mark. Every match, without regard to case, is marked. */
  match: string;
}>;

// Splits the text into parts that alternate between text without a match and a match.
// shortcut: a letter whose lower case has another length, such as İ, shifts the marks; compare by grapheme when a
// title in such a language needs it.
const split = (text: string, match: string): readonly string[] => {
  const at = text.toLowerCase().indexOf(match.toLowerCase());
  if (at < 0) return [text];
  const end = at + match.length;
  return [
    text.slice(0, at),
    text.slice(at, end),
    ...split(text.slice(end), match),
  ];
};

// A span adds no role, so a screen reader reads the text as it reads it without the marks; <mark> may be announced.
export function Highlight({ text, match }: HighlightProps) {
  if (match === "") return text;
  return split(text, match).map((part, index) =>
    index % 2 === 0 ? (
      part
    ) : (
      <span
        key={index}
        className="font-semibold text-ink underline decoration-hit decoration-4 underline-offset-4"
      >
        {part}
      </span>
    ),
  );
}
