// Based on starters/tailwind/src/Select.tsx of adobe/react-spectrum, Apache-2.0 (see NOTICE.md).
// Changed: design tokens only, a 44 px trigger, and single selection only; no className or style.
import { ChevronDown } from "lucide-react";
import {
  Button,
  Select as AriaSelect,
  type SelectProps as AriaSelectProps,
  SelectValue,
} from "react-aria-components";
import { type FieldText, FieldParts, Label } from "./Field";
import { Icon } from "./Icon";
import { OptionList, type Options } from "./Option";

export type SelectProps<T extends object> = Pick<
  AriaSelectProps<T>,
  | "name"
  | "isRequired"
  | "isDisabled"
  | "isInvalid"
  | "validate"
  | "autoFocus"
  | "value"
  | "defaultValue"
  | "onChange"
  | "placeholder"
> &
  FieldText &
  Options<T>;

export function Select<T extends object>({
  label,
  isLabelHidden = false,
  description,
  errorMessage,
  items,
  children,
  ...props
}: Readonly<SelectProps<T>>) {
  return (
    <AriaSelect {...props} className="selah-field">
      <Label isRequired={props.isRequired} isHidden={isLabelHidden}>
        {label}
      </Label>
      <Button className="selah-select-trigger">
        <SelectValue className="selah-select-value" />
        <Icon icon={ChevronDown} />
      </Button>
      <FieldParts description={description} errorMessage={errorMessage} />
      <OptionList items={items}>{children}</OptionList>
    </AriaSelect>
  );
}
