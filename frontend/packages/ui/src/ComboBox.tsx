// Based on starters/tailwind/src/ComboBox.tsx of adobe/react-spectrum, Apache-2.0 (see NOTICE.md).
// Changed: design tokens only, the `default` and `hero` variants, and single selection only; no className or style.
import { ChevronDown, Search } from "lucide-react";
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
  inputStyles,
} from "./Field";
import { Icon } from "./Icon";
import { OptionList, type Options } from "./Option";
import { Popover } from "./Popover";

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
    placeholder?: string;
    /**
     * - `default`: a field in a form.
     * - `hero`: the large round search box, with a search icon.
     * @default 'default'
     */
    variant?: "default" | "hero";
  }>;

// React Aria ignores Enter while an input method composes text, so Enter that confirms Chinese characters selects
// nothing.
export function ComboBox<T extends object>({
  label,
  description,
  errorMessage,
  placeholder,
  variant = "default",
  items,
  children,
  ...props
}: Readonly<ComboBoxProps<T>>) {
  const hero = variant === "hero";
  return (
    <AriaComboBox
      {...props}
      items={items}
      className="flex flex-col gap-1 font-sans"
    >
      <Label isRequired={props.isRequired}>{label}</Label>
      <FieldGroup variant={hero ? "hero" : "box"}>
        {hero ? <Icon icon={Search} /> : null}
        <Input placeholder={placeholder} className={inputStyles} />
        <FieldButton>
          <Icon icon={ChevronDown} />
        </FieldButton>
      </FieldGroup>
      <FieldParts description={description} errorMessage={errorMessage} />
      <Popover>
        <OptionList items={items}>{children}</OptionList>
      </Popover>
    </AriaComboBox>
  );
}
