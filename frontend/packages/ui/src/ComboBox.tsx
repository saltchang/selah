// Based on starters/tailwind/src/ComboBox.tsx of adobe/react-spectrum, Apache-2.0 (see NOTICE.md).
// Changed: design tokens only, single selection only; no className or style.
import { ChevronDown } from "lucide-react";
import {
  ComboBox as AriaComboBox,
  type ComboBoxProps as AriaComboBoxProps,
  Input,
} from "react-aria-components";
import {
  type FieldText,
  FieldButton,
  FieldGroup,
  FieldParts,
  Label,
} from "./Field";
import { Icon } from "./Icon";
import { OptionList, type Options } from "./Option";

export type ComboBoxProps<T extends object> = Pick<
  AriaComboBoxProps<T>,
  | "name"
  | "isRequired"
  | "isDisabled"
  | "isInvalid"
  | "validate"
  | "autoFocus"
  | "selectedKey"
  | "defaultSelectedKey"
  | "onSelectionChange"
  | "inputValue"
  | "defaultInputValue"
  | "onInputChange"
  | "allowsCustomValue"
  | "menuTrigger"
> &
  FieldText &
  Options<T> &
  Readonly<{
    /** Options that the field filters by the typed text. The caller filters `items` itself, such as for a search. */
    defaultItems?: readonly T[];
    placeholder?: string;
  }>;

// React Aria ignores Enter while an input method composes text, so Enter that confirms Chinese characters selects
// nothing.
export function ComboBox<T extends object>({
  label,
  isLabelHidden = false,
  description,
  errorMessage,
  placeholder,
  items,
  defaultItems,
  children,
  ...props
}: Readonly<ComboBoxProps<T>>) {
  return (
    <AriaComboBox
      {...props}
      items={items}
      defaultItems={defaultItems}
      className="selah-field"
    >
      <Label isRequired={props.isRequired} isHidden={isLabelHidden}>
        {label}
      </Label>
      <FieldGroup>
        <Input placeholder={placeholder} className="selah-field-input" />
        <FieldButton>
          <Icon icon={ChevronDown} />
        </FieldButton>
      </FieldGroup>
      <FieldParts description={description} errorMessage={errorMessage} />
      <OptionList items={items ?? defaultItems}>{children}</OptionList>
    </AriaComboBox>
  );
}
