// Based on starters/tailwind/src/NumberField.tsx of adobe/react-spectrum, Apache-2.0 (see NOTICE.md).
// Changed: design tokens only, a monospace value, and minus and plus buttons side by side with 44 px hit targets
// instead of stacked arrows; no className or style.
import { Minus, Plus } from "lucide-react";
import {
  Input,
  NumberField as AriaNumberField,
  type NumberFieldProps as AriaNumberFieldProps,
} from "react-aria-components";
import {
  type FieldText,
  FieldButton,
  FieldGroup,
  FieldParts,
  Label,
  inputStyles,
} from "./Field";
import { Icon } from "./Icon";

export type NumberFieldProps = Pick<
  AriaNumberFieldProps,
  | "name"
  | "isRequired"
  | "isDisabled"
  | "isInvalid"
  | "validate"
  | "autoFocus"
  | "value"
  | "defaultValue"
  | "onChange"
  | "minValue"
  | "maxValue"
  | "step"
> &
  FieldText &
  Readonly<{ placeholder?: string }>;

export function NumberField({
  label,
  description,
  errorMessage,
  placeholder,
  ...props
}: Readonly<NumberFieldProps>) {
  return (
    <AriaNumberField {...props} className="flex flex-col gap-1 font-sans">
      <Label isRequired={props.isRequired}>{label}</Label>
      <FieldGroup>
        <Input
          placeholder={placeholder}
          className={`${inputStyles} font-mono`}
        />
        <span className="flex gap-2">
          <FieldButton slot="decrement">
            <Icon icon={Minus} />
          </FieldButton>
          <FieldButton slot="increment">
            <Icon icon={Plus} />
          </FieldButton>
        </span>
      </FieldGroup>
      <FieldParts description={description} errorMessage={errorMessage} />
    </AriaNumberField>
  );
}
