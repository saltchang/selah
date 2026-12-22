// Based on starters/tailwind/src/CheckboxGroup.tsx and src/Checkbox.tsx of adobe/react-spectrum, Apache-2.0 (see
// NOTICE.md). Changed: design tokens only and 44 px options; a Checkbox only inside a CheckboxGroup; no className or
// style.
import { Check } from "lucide-react";
import {
  Checkbox as AriaCheckbox,
  CheckboxGroup as AriaCheckboxGroup,
  type CheckboxGroupProps as AriaCheckboxGroupProps,
  type CheckboxProps as AriaCheckboxProps,
  type CheckboxRenderProps,
} from "react-aria-components";
import type { Content } from "./content";
import { type FieldText, FieldParts, Label } from "./Field";

export type CheckboxGroupProps = Pick<
  AriaCheckboxGroupProps,
  "name" | "isRequired" | "isDisabled" | "isInvalid"
> &
  FieldText &
  Readonly<{
    /** The values of the checked options. */
    value?: readonly string[];
    defaultValue?: readonly string[];
    onChange?: (value: readonly string[]) => void;
    /** A Checkbox for each option. */
    children: Content;
    /**
     * The direction of the options. Horizontal options wrap when a row is full.
     * @default 'vertical'
     */
    orientation?: "vertical" | "horizontal";
  }>;

export function CheckboxGroup({
  label,
  isLabelHidden = false,
  description,
  errorMessage,
  children,
  value,
  defaultValue,
  orientation = "vertical",
  ...props
}: Readonly<CheckboxGroupProps>) {
  return (
    <AriaCheckboxGroup
      {...props}
      value={value === undefined ? undefined : [...value]}
      defaultValue={defaultValue === undefined ? undefined : [...defaultValue]}
      className="selah-field"
    >
      <Label isRequired={props.isRequired} isHidden={isLabelHidden}>
        {label}
      </Label>
      <div className="selah-checkbox-options" data-orientation={orientation}>
        {children}
      </div>
      <FieldParts description={description} errorMessage={errorMessage} />
    </AriaCheckboxGroup>
  );
}

export type CheckboxProps = Omit<
  AriaCheckboxProps,
  "className" | "style" | "children" | "inputRef" | "validate"
> &
  Readonly<{ children: string }>;

export function Checkbox({ children, ...props }: Readonly<CheckboxProps>) {
  return (
    <AriaCheckbox {...props} className="selah-checkbox">
      {({ isSelected }: Readonly<CheckboxRenderProps>) => (
        <>
          <span className="selah-checkbox-box">
            {isSelected ? (
              <Check
                aria-hidden
                className="selah-icon"
                data-size="small"
                strokeWidth={3}
              />
            ) : null}
          </span>
          {children}
        </>
      )}
    </AriaCheckbox>
  );
}
