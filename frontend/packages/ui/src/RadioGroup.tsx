// Based on starters/tailwind/src/RadioGroup.tsx of adobe/react-spectrum, Apache-2.0 (see NOTICE.md).
// Changed: design tokens only, the `list` and `segmented` variants, and 44 px options; no className or style.
import { createContext, use } from "react";
import {
  Radio as AriaRadio,
  RadioGroup as AriaRadioGroup,
  type RadioGroupProps as AriaRadioGroupProps,
  type RadioProps as AriaRadioProps,
} from "react-aria-components";
import type { Content } from "./content";
import { type FieldText, FieldParts, Label } from "./Field";

type Variant = "list" | "segmented";

const VariantContext = createContext<Variant>("list");

export type RadioGroupProps = Omit<
  AriaRadioGroupProps,
  "className" | "style" | "children"
> &
  FieldText &
  Readonly<{
    /** A Radio for each option. */
    children: Content;
    /**
     * - `list`: a round mark before each option; for options with longer text.
     * - `segmented`: options side by side on a track, which wrap when a row is full; the selected one is raised and
     *   bold.
     * @default 'list'
     */
    variant?: Variant;
  }>;

export function RadioGroup({
  label,
  isLabelHidden = false,
  description,
  errorMessage,
  children,
  variant = "list",
  ...props
}: Readonly<RadioGroupProps>) {
  return (
    <AriaRadioGroup
      {...props}
      orientation={variant === "segmented" ? "horizontal" : "vertical"}
      className="selah-field"
    >
      <Label isRequired={props.isRequired} isHidden={isLabelHidden}>
        {label}
      </Label>
      <div className="selah-radio-options" data-variant={variant}>
        <VariantContext value={variant}>{children}</VariantContext>
      </div>
      <FieldParts description={description} errorMessage={errorMessage} />
    </AriaRadioGroup>
  );
}

export type RadioProps = Omit<
  AriaRadioProps,
  "className" | "style" | "children" | "inputRef"
> &
  Readonly<{ children: string }>;

export function Radio({ children, ...props }: Readonly<RadioProps>) {
  const variant = use(VariantContext);
  return (
    <AriaRadio {...props} className="selah-radio" data-variant={variant}>
      {variant === "list" ? <span className="selah-radio-mark" /> : null}
      {children}
    </AriaRadio>
  );
}
