// Based on starters/tailwind/src/TokenField.tsx of adobe/react-spectrum, Apache-2.0 (see NOTICE.md), and the tag field
// example (TagFieldValue.ts) of React Aria's TokenField documentation.
// Changed: design tokens only, a 44 px field, and a value of plain strings; no className or style.
import {
  Text,
  Token,
  TokenField,
  type TokenFieldProps,
  TokenFieldValue,
  TokenInput,
  type TokenInputRenderProps,
} from "react-aria-components";
import type { TokenFieldSegment } from "react-aria-components/TokenField";
import { ErrorText, Label, fieldStyles } from "./Field";

// A comma (also the Chinese ， and 、) or a new line ends a tag. A space does not, so a tag can have several words.
const SEPARATOR = /[,，、\n]/u;

class TagValue extends TokenFieldValue {
  protected override tokenize(text: string): TokenFieldSegment[] {
    const parts = text.split(SEPARATOR);
    const last = parts.length - 1;
    return parts
      .map((part, index): TokenFieldSegment =>
        index === last
          ? { type: "text", text: part }
          : { type: "token", text: part.trim() },
      )
      .filter((segment: Readonly<TokenFieldSegment>) => segment.text !== "");
  }
}

type Segments = Readonly<{ segments: readonly Readonly<TokenFieldSegment>[] }>;

const tagsOf = (value: Segments): readonly string[] =>
  value.segments
    .filter((segment: Readonly<TokenFieldSegment>) => segment.type === "token")
    .map((segment: Readonly<TokenFieldSegment>) => segment.text);

export type TagFieldProps = Omit<
  TokenFieldProps,
  | "className"
  | "style"
  | "children"
  | "value"
  | "defaultValue"
  | "onChange"
  | "allowsNewlines"
> &
  Readonly<{
    label: string;
    description?: string;
    /** The tags when the field first shows. */
    defaultTags?: readonly string[];
    /** Called with every tag after each change. */
    onChange?: (tags: readonly string[]) => void;
    /** The error message. TokenField has no validation, so the screen that checks the tags sets it. */
    errorMessage?: string;
  }>;

const input =
  (isInvalid: boolean) => (renderProps: Readonly<TokenInputRenderProps>) =>
    fieldStyles({
      ...renderProps,
      isInvalid,
      isFocusVisible: renderProps.isFocused,
      class: "flex min-h-hit-min w-full flex-wrap items-center gap-1 px-3 py-2",
    });

// Enter, a comma or a new line turns the text before it into a tag. Backspace after a tag removes it.
export function TagField({
  label,
  description,
  defaultTags = [],
  onChange,
  errorMessage,
  ...props
}: Readonly<TagFieldProps>) {
  return (
    <TokenField
      {...props}
      allowsNewlines
      defaultValue={
        new TagValue(defaultTags.map((text) => ({ type: "token", text })))
      }
      onChange={(value: Segments) => onChange?.(tagsOf(value))}
      className="flex flex-col gap-1 font-sans"
    >
      <Label>{label}</Label>
      <TokenInput className={input(errorMessage !== undefined)}>
        {(segment: Readonly<TokenFieldSegment>) => (
          <Token className="inline-flex h-7 items-center rounded-full border border-ink-faint bg-paper-soft px-2 text-fs-2xs text-ink-soft selected:bg-selected selected:font-semibold">
            {segment.text}
          </Token>
        )}
      </TokenInput>
      {/* TokenField has one description slot, so the error message shares it and a screen reader reads both. */}
      {description === undefined && errorMessage === undefined ? null : (
        <Text slot="description" className="flex flex-col gap-1">
          {description === undefined ? null : (
            <span className="font-sans text-fs-2xs text-ink-mute">
              {description}
            </span>
          )}
          {errorMessage === undefined ? null : (
            <ErrorText>{errorMessage}</ErrorText>
          )}
        </Text>
      )}
    </TokenField>
  );
}
