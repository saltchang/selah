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
import { tv } from "tailwind-variants";
import type { Elements } from "./elements";
import { type FieldText, FieldParts, Label } from "./Field";
import { focusRing } from "./focusRing";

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
    children: Elements;
  }>;

export function CheckboxGroup({
  label,
  description,
  errorMessage,
  children,
  value,
  defaultValue,
  ...props
}: Readonly<CheckboxGroupProps>) {
  return (
    <AriaCheckboxGroup
      {...props}
      value={value === undefined ? undefined : [...value]}
      defaultValue={defaultValue === undefined ? undefined : [...defaultValue]}
      className="flex flex-col gap-1 font-sans"
    >
      <Label isRequired={props.isRequired}>{label}</Label>
      <div className="flex flex-col">{children}</div>
      <FieldParts description={description} errorMessage={errorMessage} />
    </AriaCheckboxGroup>
  );
}

// A checked box is filled and shows a check mark, so the state shows by more than a color.
const box = tv({
  extend: focusRing,
  base: "box-border flex size-5 shrink-0 items-center justify-center rounded-sm border-2 transition",
  variants: {
    isSelected: {
      false:
        "border-ink-faint bg-card group-hover:border-ink-mute group-pressed:border-ink-soft forced-colors:bg-[Field]",
      true: "border-primary bg-primary text-on-primary forced-colors:border-[Highlight] forced-colors:bg-[Highlight] forced-colors:text-[HighlightText]",
    },
    isInvalid: { true: "border-danger forced-colors:border-[Mark]" },
  },
});

export type CheckboxProps = Omit<
  AriaCheckboxProps,
  "className" | "style" | "children" | "inputRef" | "validate"
> &
  Readonly<{ children: string }>;

export function Checkbox({ children, ...props }: Readonly<CheckboxProps>) {
  return (
    <AriaCheckbox
      {...props}
      className="group flex min-h-hit-min min-w-hit-min cursor-default items-center gap-3 font-sans text-fs-md text-ink transition disabled:opacity-50 forced-colors:disabled:text-[GrayText] forced-color-adjust-none"
    >
      {(renderProps: Readonly<CheckboxRenderProps>) => (
        <>
          <span className={box(renderProps)}>
            {renderProps.isSelected ? (
              <Check aria-hidden className="size-4" strokeWidth={3} />
            ) : null}
          </span>
          {children}
        </>
      )}
    </AriaCheckbox>
  );
}
