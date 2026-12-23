// Based on starters/tailwind/src/Field.tsx and src/FieldButton.tsx of adobe/react-spectrum, Apache-2.0 (see NOTICE.md).
// Changed: design tokens only, 44 px fields and buttons, a required mark, and an error icon; no className or style.
import { CircleAlert } from "lucide-react";
import type { ReactElement } from "react";
import {
  Button as AriaButton,
  type ButtonProps as AriaButtonProps,
  FieldError as AriaFieldError,
  Group,
  Label as AriaLabel,
  Text,
} from "react-aria-components";
import type { Content } from "./content";
import { Icon } from "./Icon";

type Validation = Readonly<{
  isInvalid: boolean;
  validationErrors: readonly string[];
}>;

export type FieldText = Readonly<{
  /** The label. */
  label: string;
  /**
   * Shows the label only to screen readers. Use it where the place already names the field: a search box, a cell of a
   * table, or a title. A field of a form shows its label.
   */
  isLabelHidden?: boolean;
  /** Help text below the field. */
  description?: string;
  /** The error message, or a function that returns it from the validation result. */
  errorMessage?: string | ((validation: Validation) => string);
}>;

// The mark is only visual: the field itself tells screen readers that it is required.
export function Label({
  children,
  isRequired = false,
  isHidden = false,
}: Readonly<{
  children: string;
  isRequired?: boolean | undefined;
  isHidden?: boolean;
}>) {
  return (
    <AriaLabel className={isHidden ? "selah-visually-hidden" : "selah-label"}>
      {children}
      {isRequired ? (
        <span aria-hidden className="selah-label-required">
          *
        </span>
      ) : null}
    </AriaLabel>
  );
}

export function Description({ children }: Readonly<{ children: string }>) {
  return (
    <Text slot="description" className="selah-description">
      {children}
    </Text>
  );
}

/** An error message for a field without React Aria's validation, such as TagField and DropZone. */
export function ErrorText({
  id,
  children,
}: Readonly<{ id?: string; children: string }>) {
  return (
    <span id={id} className="selah-error-text">
      <Icon icon={CircleAlert} />
      {children}
    </span>
  );
}

export function FieldError({
  children,
}: Readonly<{ children: FieldText["errorMessage"] }>) {
  return (
    <AriaFieldError className="selah-error-text">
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
}: Pick<FieldText, "description" | "errorMessage">) {
  return (
    <>
      {description === undefined ? null : (
        <Description>{description}</Description>
      )}
      <FieldError>{errorMessage}</FieldError>
    </>
  );
}

export function FieldGroup({
  children,
  variant = "box",
}: Readonly<{
  children: Content;
  /** `box` has the corners of a text field; `pill` is round, for search; `hero` is the large box of SearchBox. */
  variant?: "box" | "pill" | "hero";
}>) {
  return (
    <Group className="selah-field-group" data-variant={variant}>
      {children}
    </Group>
  );
}

// A round button inside a field. A transparent area makes its hit target 44 px.
export function FieldButton(
  props: Readonly<
    Omit<AriaButtonProps, "className" | "style" | "children"> & {
      children: Readonly<ReactElement>;
    }
  >,
) {
  return <AriaButton {...props} className="selah-field-button" />;
}
