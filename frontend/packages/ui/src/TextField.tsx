// Based on starters/tailwind/src/TextField.tsx of adobe/react-spectrum, Apache-2.0 (see NOTICE.md).
// Changed: design tokens only, a 44 px field, a multiline field, and a required mark; no className or style.
import {
  TextField as AriaTextField,
  type TextFieldProps as AriaTextFieldProps,
  Input,
  TextArea,
} from "react-aria-components";
import { type FieldText, FieldParts, Label } from "./Field";

export type TextFieldProps = Pick<
  AriaTextFieldProps,
  | "name"
  | "isRequired"
  | "isDisabled"
  | "isInvalid"
  | "validate"
  | "autoFocus"
  | "value"
  | "defaultValue"
  | "onChange"
  | "onKeyDown"
  | "isReadOnly"
  | "autoComplete"
  | "inputMode"
  | "minLength"
  | "maxLength"
  | "spellCheck"
> &
  FieldText &
  Readonly<{
    placeholder?: string;
    /** The kind of text the field takes, which sets the keyboard on a phone and lets a password manager fill it. */
    type?: "text" | "email" | "password" | "url" | "search" | "tel";
    /** A multiline field for longer text, such as lyrics and comments. */
    multiline?: boolean;
    /**
     * - `default`: a field in a form.
     * - `title`: the text has the size of a page's title, for the title of a work or an album.
     * - `title-small`: the text has the size of a section's title, for the title of a version.
     * @default 'default'
     */
    variant?: "default" | "title" | "title-small";
    /** Shows the text in the monospace font, for a key, a time signature or a year. */
    isMono?: boolean;
  }>;

export function TextField({
  label,
  isLabelHidden = false,
  description,
  errorMessage,
  placeholder,
  multiline = false,
  variant = "default",
  isMono = false,
  ...props
}: Readonly<TextFieldProps>) {
  const input = {
    placeholder,
    className: "selah-text-input",
    "data-variant": variant,
    "data-mono": isMono || undefined,
  };
  return (
    <AriaTextField {...props} className="selah-field">
      <Label isRequired={props.isRequired} isHidden={isLabelHidden}>
        {label}
      </Label>
      {multiline ? <TextArea {...input} /> : <Input {...input} />}
      <FieldParts description={description} errorMessage={errorMessage} />
    </AriaTextField>
  );
}
