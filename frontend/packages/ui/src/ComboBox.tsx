// Based on starters/tailwind/src/ComboBox.tsx of adobe/react-spectrum, Apache-2.0 (see NOTICE.md).
// Changed: design tokens only, the `default` and `hero` variants, and single selection only; no className or style.
import { ChevronDown, Search, X } from "lucide-react";
import { use, useRef } from "react";
import {
  ComboBox as AriaComboBox,
  type ComboBoxProps as AriaComboBoxProps,
  ComboBoxStateContext,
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
    /**
     * - `default`: a field in a form.
     * - `hero`: the large round search box. Its label is only for screen readers, its options are as wide as the box,
     *   and the first option has the virtual focus, so Enter chooses it.
     * @default 'default'
     */
    variant?: "default" | "hero";
    /** The name of the button that clears the text of the `hero` variant. Without it, the button does not show. */
    clearLabel?: string;
  }>;

// React Aria ignores Enter while an input method composes text, so Enter that confirms Chinese characters selects
// nothing.
export function ComboBox<T extends object>({
  label,
  isLabelHidden = false,
  description,
  errorMessage,
  placeholder,
  variant = "default",
  clearLabel,
  items,
  defaultItems,
  children,
  ...props
}: Readonly<ComboBoxProps<T>>) {
  const hero = variant === "hero";
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <AriaComboBox
      {...props}
      items={items}
      defaultItems={defaultItems}
      className="selah-field"
    >
      <Label isRequired={props.isRequired} isHidden={hero || isLabelHidden}>
        {label}
      </Label>
      <FieldGroup variant={hero ? "hero" : "box"}>
        {hero ? <Icon icon={Search} /> : null}
        <Input
          ref={inputRef}
          placeholder={placeholder}
          className="selah-field-input"
        />
        {hero ? (
          <ClearButton
            label={clearLabel}
            onClear={() => inputRef.current?.focus()}
          />
        ) : (
          <FieldButton>
            <Icon icon={ChevronDown} />
          </FieldButton>
        )}
      </FieldGroup>
      <FieldParts description={description} errorMessage={errorMessage} />
      <OptionList items={items ?? defaultItems} variant={variant}>
        {children}
      </OptionList>
    </AriaComboBox>
  );
}

function ClearButton({
  label,
  onClear,
}: Readonly<{
  label: string | undefined;
  onClear: () => void;
}>) {
  const state = use(ComboBoxStateContext);
  if (label === undefined || !state?.inputValue) return null;
  return (
    // The null slot keeps the button from becoming the trigger of the options.
    <FieldButton
      slot={null}
      // While the options show, React Aria hides the button from screen readers, so Tab must not reach it either.
      excludeFromTabOrder={state.isOpen}
      aria-label={label}
      onPress={() => {
        state.setValue(null);
        state.setInputValue("");
        onClear();
      }}
    >
      <Icon icon={X} />
    </FieldButton>
  );
}
