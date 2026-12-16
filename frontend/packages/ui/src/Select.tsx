// Based on starters/tailwind/src/Select.tsx of adobe/react-spectrum, Apache-2.0 (see NOTICE.md).
// Changed: design tokens only, a 44 px trigger, and single selection only; no className or style.
import { ChevronDown } from "lucide-react";
import {
  Button,
  type ButtonRenderProps,
  Select as AriaSelect,
  type SelectProps as AriaSelectProps,
  SelectValue,
} from "react-aria-components";
import { type FieldText, FieldParts, Label, fieldStyles } from "./Field";
import { Icon } from "./Icon";
import { OptionList, type Options } from "./Option";
import { Popover } from "./Popover";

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

const trigger = (renderProps: Readonly<ButtonRenderProps>) =>
  fieldStyles({
    ...renderProps,
    class:
      "flex h-hit-min w-full cursor-default items-center gap-2 ps-3 pe-2 text-start hover:bg-hover pressed:bg-pressed",
  });

export function Select<T extends object>({
  label,
  description,
  errorMessage,
  items,
  children,
  ...props
}: Readonly<SelectProps<T>>) {
  return (
    <AriaSelect {...props} className="group flex flex-col gap-1 font-sans">
      <Label isRequired={props.isRequired}>{label}</Label>
      <Button className={trigger}>
        <SelectValue className="flex-1 truncate placeholder-shown:text-ink-mute" />
        <Icon icon={ChevronDown} />
      </Button>
      <FieldParts description={description} errorMessage={errorMessage} />
      <Popover>
        <OptionList items={items}>{children}</OptionList>
      </Popover>
    </AriaSelect>
  );
}
