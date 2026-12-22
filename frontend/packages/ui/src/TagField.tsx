// Based on starters/tailwind/src/TokenField.tsx of adobe/react-spectrum, Apache-2.0 (see NOTICE.md), and the tag field
// example (TagFieldValue.ts) of React Aria's TokenField documentation.
// Changed: design tokens only, a 44 px field, and a value of plain strings; no className or style.
import { X } from "lucide-react";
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
import { ErrorText, FieldButton, Label } from "./Field";
import { Icon } from "./Icon";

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
    /** Shows the label only to screen readers, such as below a heading that already names the tags. */
    isLabelHidden?: boolean;
    description?: string;
    /** The hint after the last tag while the member has typed no text, such as "Add a theme". */
    placeholder?: string;
    /**
     * The name a screen reader reads for the remove button of a tag, such as `Remove ${tag}`. Without it, the tags have
     * no remove button, and Backspace removes the last one.
     */
    removeLabel?: (tag: string) => string;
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
  isLabelHidden = false,
  description,
  placeholder,
  removeLabel,
  defaultTags = [],
  onChange,
  errorMessage,
  ...props
}: Readonly<TagFieldProps>) {
  const [isHovered, setIsHovered] = useState(false);
  const [value, setValue] = useState(
    () => new TagValue(defaultTags.map((text) => ({ type: "token", text }))),
  );
  const change = (next: Segments) => {
    setValue(
      next instanceof TagValue ? next : new TagValue([...next.segments]),
    );
    onChange?.(tagsOf(next));
  };
  const hasText = value.segments.some(
    (segment: Readonly<TokenFieldSegment>) => segment.type === "text",
  );
  return (
    <TokenField
      {...props}
      allowsNewlines
      value={value}
      onChange={change}
      className="selah-field"
    >
      <Label isHidden={isLabelHidden}>{label}</Label>
      <TokenInput
        className="selah-tag-input"
        // TokenInput tracks the hover but, unlike the other inputs, renders no data-hovered.
        onHoverChange={setIsHovered}
        data-hovered={isHovered || undefined}
        data-invalid={errorMessage !== undefined || undefined}
        data-removable={removeLabel !== undefined || undefined}
        data-placeholder={hasText ? undefined : placeholder}
        aria-placeholder={placeholder}
      >
        {(segment: Readonly<TokenFieldSegment>) => (
          <Token className="selah-tag">
            {segment.text}
            {props.isDisabled ? null : (
              <RemoveButton
                label={removeLabel?.(segment.text)}
                onRemove={() =>
                  change(
                    new TagValue(
                      value.segments.filter(
                        (other: Readonly<TokenFieldSegment>) =>
                          other !== segment,
                      ),
                    ),
                  )
                }
              />
            )}
          </Token>
        )}
      </TokenInput>
      <TagMessages description={description} errorMessage={errorMessage} />
    </TokenField>
  );
}

// TokenField has one description slot, so the error message shares it and a screen reader reads both.
function TagMessages({
  description,
  errorMessage,
}: Pick<TagFieldProps, "description" | "errorMessage">) {
  if (description === undefined && errorMessage === undefined) return null;
  return (
    <Text slot="description" className="selah-field-messages">
      {description === undefined ? null : (
        <span className="selah-description">{description}</span>
      )}
      {errorMessage === undefined ? null : (
        <ErrorText>{errorMessage}</ErrorText>
      )}
    </Text>
  );
}

function RemoveButton({
  label,
  onRemove,
}: Readonly<{ label: string | undefined; onRemove: () => void }>) {
  if (label === undefined) return null;
  return (
    <FieldButton aria-label={label} onPress={onRemove}>
      <Icon icon={X} size="small" />
    </FieldButton>
  );
}
