// Based on starters/tailwind/src/RadioGroup.tsx of adobe/react-spectrum, Apache-2.0 (see NOTICE.md).
// Changed: design tokens only, the `list` and `segmented` variants, and 44 px options; no className or style.
import { createContext, use } from "react";
import {
  Radio as AriaRadio,
  RadioGroup as AriaRadioGroup,
  type RadioGroupProps as AriaRadioGroupProps,
  type RadioProps as AriaRadioProps,
  type RadioRenderProps,
} from "react-aria-components";
import { tv } from "tailwind-variants";
import type { Elements } from "./elements";
import { type FieldText, FieldParts, Label } from "./Field";
import { focusRing } from "./focusRing";

type Variant = "list" | "segmented";

const VariantContext = createContext<Variant>("list");

export type RadioGroupProps = Omit<
  AriaRadioGroupProps,
  "className" | "style" | "children"
> &
  FieldText &
  Readonly<{
    /** A Radio for each option. */
    children: Elements;
    /**
     * - `list`: a round mark before each option; for options with longer text.
     * - `segmented`: options side by side on a track; the selected one is raised and bold.
     * @default 'list'
     */
    variant?: Variant;
  }>;

const options = tv({
  variants: {
    variant: {
      list: "flex flex-col",
      segmented: "flex w-fit gap-1 rounded-md bg-paper-soft p-1",
    },
  },
});

export function RadioGroup({
  label,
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
      className="flex flex-col gap-1 font-sans"
    >
      <Label isRequired={props.isRequired}>{label}</Label>
      <div className={options({ variant })}>
        <VariantContext value={variant}>{children}</VariantContext>
      </div>
      <FieldParts description={description} errorMessage={errorMessage} />
    </AriaRadioGroup>
  );
}

const radio = tv({
  base: "group flex min-h-hit-min min-w-hit-min cursor-default items-center gap-3 font-sans text-ink transition disabled:opacity-50 forced-colors:disabled:text-[GrayText]",
  variants: {
    variant: {
      list: "text-fs-md",
      segmented:
        "rounded-sm px-4 text-fs-xs outline-focus outline-offset-2 justify-center",
    },
    isFocusVisible: { true: "" },
    isSelected: { true: "" },
  },
  compoundVariants: [
    { variant: "segmented", isFocusVisible: true, class: "outline-2" },
    {
      variant: "segmented",
      isSelected: true,
      class: "bg-card font-semibold shadow-card",
    },
    {
      variant: "segmented",
      isSelected: false,
      class: "text-ink-soft hover:bg-hover pressed:bg-pressed",
    },
  ],
});

// The selected mark is a filled dot, so the state shows by more than a color.
const mark = tv({
  extend: focusRing,
  base: "box-border size-5 shrink-0 rounded-full border-2 bg-card transition forced-colors:bg-[Field]",
  variants: {
    isSelected: {
      false: "border-ink-faint group-hover:border-ink-mute",
      true: "border-6 border-primary forced-colors:border-[Highlight]",
    },
    isInvalid: { true: "border-danger forced-colors:border-[Mark]" },
  },
});

export type RadioProps = Omit<
  AriaRadioProps,
  "className" | "style" | "children" | "inputRef"
> &
  Readonly<{ children: string }>;

export function Radio({ children, ...props }: Readonly<RadioProps>) {
  const variant = use(VariantContext);
  return (
    <AriaRadio
      {...props}
      className={(renderProps: Readonly<RadioRenderProps>) =>
        radio({ ...renderProps, variant })
      }
    >
      {(renderProps: Readonly<RadioRenderProps>) => (
        <>
          {variant === "list" ? <span className={mark(renderProps)} /> : null}
          {children}
        </>
      )}
    </AriaRadio>
  );
}
