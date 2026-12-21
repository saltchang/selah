// Based on starters/tailwind/src/TokenField.tsx of adobe/react-spectrum, Apache-2.0 (see NOTICE.md), and the tag field
// example (TagFieldValue.ts) of React Aria's TokenField documentation.
// Changed: design tokens only, a 44 px field, and a value of plain strings; no className or style.
import { useState } from "react";
import {
  Text,
  Token,
  TokenField,
  type TokenFieldProps,
  TokenFieldValue,
  TokenInput,
} from "react-aria-components";
import type { TokenFieldSegment } from "react-aria-components/TokenField";
import { ErrorText, Label } from "./Field";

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

// Enter, a comma or a new line turns the text before it into a tag. Backspace after a tag removes it.
export function TagField({
  label,
  description,
  defaultTags = [],
  onChange,
  errorMessage,
  ...props
}: Readonly<TagFieldProps>) {
  const [isHovered, setIsHovered] = useState(false);
  return (
    <TokenField
      {...props}
      allowsNewlines
      defaultValue={
        new TagValue(defaultTags.map((text) => ({ type: "token", text })))
      }
      onChange={(value: Segments) => onChange?.(tagsOf(value))}
      className="selah-field"
    >
      <Label>{label}</Label>
      <TokenInput
        className="selah-tag-input"
        // TokenInput tracks the hover but, unlike the other inputs, renders no data-hovered.
        onHoverChange={setIsHovered}
        data-hovered={isHovered || undefined}
        data-invalid={errorMessage !== undefined || undefined}
      >
        {(segment: Readonly<TokenFieldSegment>) => (
          <Token className="selah-tag">{segment.text}</Token>
        )}
      </TokenInput>
      {/* TokenField has one description slot, so the error message shares it and a screen reader reads both. */}
      {description === undefined && errorMessage === undefined ? null : (
        <Text slot="description" className="selah-field-messages">
          {description === undefined ? null : (
            <span className="selah-description">{description}</span>
          )}
          {errorMessage === undefined ? null : (
            <ErrorText>{errorMessage}</ErrorText>
          )}
        </Text>
      )}
    </TokenField>
  );
}
