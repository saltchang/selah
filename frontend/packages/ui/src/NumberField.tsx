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
  Readonly<{
    placeholder?: string;
    /** The format of the number, such as `{ useGrouping: false }` for a year. */
    formatOptions?: Readonly<Intl.NumberFormatOptions>;
    /** Hides the minus and plus buttons, for a number that nobody steps through, such as a year. */
    hidesButtons?: boolean;
  }>;

export function NumberField({
  label,
  isLabelHidden = false,
  description,
  errorMessage,
  placeholder,
  hidesButtons = false,
  ...props
}: Readonly<NumberFieldProps>) {
  return (
    <AriaNumberField {...props} className="selah-field">
      <Label isRequired={props.isRequired} isHidden={isLabelHidden}>
        {label}
      </Label>
      <FieldGroup>
        <Input
          placeholder={placeholder}
          className="selah-field-input"
          data-mono
        />
        {hidesButtons ? null : (
          <span className="selah-number-field-buttons">
            <FieldButton slot="decrement">
              <Icon icon={Minus} />
            </FieldButton>
            <FieldButton slot="increment">
              <Icon icon={Plus} />
            </FieldButton>
          </span>
        )}
      </FieldGroup>
      <FieldParts description={description} errorMessage={errorMessage} />
    </AriaNumberField>
  );
}
