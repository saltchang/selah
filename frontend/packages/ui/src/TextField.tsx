// Based on starters/tailwind/src/TextField.tsx of adobe/react-spectrum, Apache-2.0 (see NOTICE.md).
// Changed: design tokens only, a 44 px field, a multiline field, and a required mark; no className or style.
import {
  TextField as AriaTextField,
  type TextFieldProps as AriaTextFieldProps,
  Input,
  type InputRenderProps,
  TextArea,
} from "react-aria-components";
import { type FieldText, FieldParts, Label, fieldStyles } from "./Field";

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
  | "isReadOnly"
  | "autoComplete"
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
  }>;

const textBox =
  (multiline: boolean) => (renderProps: Readonly<InputRenderProps>) =>
    fieldStyles({
      ...renderProps,
      isFocusVisible: renderProps.isFocused,
      class: multiline ? "min-h-24 w-full px-3 py-2" : "h-hit-min w-full px-3",
    });

export function TextField({
  label,
  description,
  errorMessage,
  placeholder,
  multiline = false,
  ...props
}: Readonly<TextFieldProps>) {
  return (
    <AriaTextField {...props} className="flex flex-col gap-1 font-sans">
      <Label isRequired={props.isRequired}>{label}</Label>
      {multiline ? (
        <TextArea placeholder={placeholder} className={textBox(true)} />
      ) : (
        <Input placeholder={placeholder} className={textBox(false)} />
      )}
      <FieldParts description={description} errorMessage={errorMessage} />
    </AriaTextField>
  );
}
