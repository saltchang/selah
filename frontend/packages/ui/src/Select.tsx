// Based on starters/tailwind/src/Select.tsx of adobe/react-spectrum, Apache-2.0 (see NOTICE.md).
// Changed: design tokens only, a 44 px trigger, and single selection only; no className or style.
import { ChevronDown } from "lucide-react";
import { useCallback, useState } from "react";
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
  Options<T> & {
    /** Takes the focus and opens the list, for the Select that replaces a DeferredSelect. */
    opensOnMount?: boolean;
  };

export function Select<T extends object>({
  label,
  isLabelHidden = false,
  description,
  errorMessage,
  items,
  children,
  opensOnMount = false,
  ...props
}: Readonly<SelectProps<T>>) {
  const [isOpen, setOpen] = useState(false);
  // React Aria returns the focus to the element that had it when the list opened, so the button takes the focus first.
  const focusAndOpen = useCallback(
    (button: Readonly<Pick<HTMLElement, "focus">> | null) => {
      button?.focus();
      setOpen(button !== null);
    },
    [],
  );
  return (
    <AriaSelect
      {...props}
      isOpen={isOpen}
      onOpenChange={setOpen}
      className="selah-field"
    >
      <Label isRequired={props.isRequired} isHidden={isLabelHidden}>
        {label}
      </Label>
      <Button
        ref={opensOnMount ? focusAndOpen : undefined}
        className="selah-select-trigger"
      >
        <SelectValue className="selah-select-value" />
        <Icon icon={ChevronDown} />
      </Button>
      <FieldParts description={description} errorMessage={errorMessage} />
      <OptionList items={items}>{children}</OptionList>
    </AriaSelect>
  );
}
