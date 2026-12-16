// Based on starters/tailwind/src/Field.tsx and src/FieldButton.tsx of adobe/react-spectrum, Apache-2.0 (see NOTICE.md).
// Changed: design tokens only, 44 px fields and buttons, a required mark, and an error icon; no className or style.
import { CircleAlert } from "lucide-react";
import type { ReactElement } from "react";
import {
  Button as AriaButton,
  type ButtonProps as AriaButtonProps,
  FieldError as AriaFieldError,
  Group,
  type GroupRenderProps,
  Label as AriaLabel,
  Text,
} from "react-aria-components";
import { tv } from "tailwind-variants";
import type { Elements } from "./elements";
import { focusRing } from "./focusRing";
import { Icon } from "./Icon";

type Validation = Readonly<{
  isInvalid: boolean;
  validationErrors: readonly string[];
}>;

export type FieldText = Readonly<{
  /** The visible label. */
  label: string;
  /** Help text below the field. */
  description?: string;
  /** The error message, or a function that returns it from the validation result. */
  errorMessage?: string | ((validation: Validation) => string);
}>;

// The mark is only visual: the field itself tells screen readers that it is required.
export function Label({
  children,
  isRequired = false,
}: Readonly<{ children: string; isRequired?: boolean | undefined }>) {
  return (
    <AriaLabel className="w-fit cursor-default font-sans text-fs-xs font-medium text-ink-soft">
      {children}
      {isRequired ? (
        <span aria-hidden className="ms-1 text-danger">
          *
        </span>
      ) : null}
    </AriaLabel>
  );
}

export function Description({ children }: Readonly<{ children: string }>) {
  return (
    <Text slot="description" className="font-sans text-fs-2xs text-ink-mute">
      {children}
    </Text>
  );
}

const errorText =
  "flex items-start gap-1 font-sans text-fs-xs text-danger forced-colors:text-[Mark]";

/** An error message for a field without React Aria's validation, such as TagField and DropZone. */
export function ErrorText({
  id,
  children,
}: Readonly<{ id?: string; children: string }>) {
  return (
    <span id={id} className={errorText}>
      <Icon icon={CircleAlert} />
      {children}
    </span>
  );
}

export function FieldError({
  children,
}: Readonly<{ children: FieldText["errorMessage"] }>) {
  return (
    <AriaFieldError className={errorText}>
      {(validation: Validation) => (
        <>
          <Icon icon={CircleAlert} />
          {typeof children === "function"
            ? children(validation)
            : (children ?? validation.validationErrors.join(" "))}
        </>
      )}
    </AriaFieldError>
  );
}

export function FieldParts({
  description,
  errorMessage,
}: Omit<FieldText, "label">) {
  return (
    <>
      {description === undefined ? null : (
        <Description>{description}</Description>
      )}
      <FieldError>{errorMessage}</FieldError>
    </>
  );
}

// The border and background of a text box. A text box shows the focus ring whenever it has focus, because typing
// needs the caret's position, whether the focus came from the keyboard or a pointer.
export const fieldStyles = tv({
  extend: focusRing,
  base: "box-border min-w-0 rounded-sm border border-ink-faint bg-card font-sans text-fs-md text-ink transition forced-colors:bg-[Field]",
  variants: {
    isHovered: { true: "border-ink-mute" },
    isInvalid: { true: "border-danger forced-colors:border-[Mark]" },
    isDisabled: { true: "opacity-50" },
  },
});

export const inputStyles =
  "min-w-0 flex-1 bg-transparent font-sans text-fs-md text-ink outline-0 placeholder:text-ink-mute";

export function FieldGroup({
  children,
  variant = "box",
}: Readonly<{
  children: Elements;
  /** `box` has the corners of a text field; `pill` is round, for search; `hero` is the large round search box. */
  variant?: "box" | "pill" | "hero";
}>) {
  return (
    <Group
      className={(renderProps: Readonly<GroupRenderProps>) =>
        fieldGroupStyles({
          ...renderProps,
          isFocusVisible: renderProps.isFocusWithin,
          variant,
        })
      }
    >
      {children}
    </Group>
  );
}

const fieldGroupStyles = tv({
  extend: fieldStyles,
  base: "flex items-center gap-1",
  variants: {
    variant: {
      box: "h-hit-min ps-3 pe-1",
      pill: "h-hit-min rounded-full ps-3 pe-1",
      hero: "h-14 rounded-full ps-5 pe-2 text-fs-lg shadow-card",
    },
  },
});

// A round button inside a field. A transparent area makes its hit target 44 px.
export function FieldButton(
  props: Readonly<
    Omit<AriaButtonProps, "className" | "style" | "children"> & {
      children: Readonly<ReactElement>;
    }
  >,
) {
  return <AriaButton {...props} className={fieldButtonStyles} />;
}

const fieldButtonStyles = tv({
  extend: focusRing,
  base: "relative flex size-9 shrink-0 cursor-default items-center justify-center rounded-full text-ink-mute transition before:absolute before:-inset-1 hover:bg-hover pressed:bg-pressed disabled:opacity-50",
});
