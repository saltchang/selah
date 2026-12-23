// Based on starters/tailwind/src/SearchField.tsx of adobe/react-spectrum, Apache-2.0 (see NOTICE.md).
// Changed: design tokens only and a round field; no className or style.
import { Search, X } from "lucide-react";
import {
  Input,
  SearchField as AriaSearchField,
  type SearchFieldProps as AriaSearchFieldProps,
} from "react-aria-components";
import {
  type FieldText,
  FieldButton,
  FieldGroup,
  FieldParts,
  Label,
} from "./Field";
import { Icon } from "./Icon";

export type SearchFieldProps = Pick<
  AriaSearchFieldProps,
  | "name"
  | "isRequired"
  | "isDisabled"
  | "isInvalid"
  | "validate"
  | "autoFocus"
  | "value"
  | "defaultValue"
  | "onChange"
  | "onSubmit"
  | "onClear"
> &
  FieldText &
  Readonly<{
    placeholder?: string;
    /**
     * - `pill`: the 44 px field that filters a list.
     * - `hero`: the large search box of SearchBox.
     * @default 'pill'
     */
    variant?: "pill" | "hero";
  }>;

export function SearchField({
  label,
  isLabelHidden = false,
  description,
  errorMessage,
  placeholder,
  variant = "pill",
  ...props
}: Readonly<SearchFieldProps>) {
  return (
    <AriaSearchField {...props} className="selah-field selah-search-field">
      <Label isRequired={props.isRequired} isHidden={isLabelHidden}>
        {label}
      </Label>
      <FieldGroup variant={variant}>
        <Icon icon={Search} />
        <Input
          placeholder={placeholder}
          className="selah-field-input selah-search-field-input"
        />
        <span className="selah-search-field-clear">
          <FieldButton>
            <Icon icon={X} />
          </FieldButton>
        </span>
      </FieldGroup>
      <FieldParts description={description} errorMessage={errorMessage} />
    </AriaSearchField>
  );
}
