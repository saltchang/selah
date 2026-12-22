// Based on starters/tailwind/src/SearchField.tsx of adobe/react-spectrum, Apache-2.0 (see NOTICE.md).
// Changed: design tokens only and a round 44 px field; no className or style.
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
  Readonly<{ placeholder?: string }>;

export function SearchField({
  label,
  isLabelHidden = false,
  description,
  errorMessage,
  placeholder,
  ...props
}: Readonly<SearchFieldProps>) {
  return (
    <AriaSearchField {...props} className="selah-field selah-search-field">
      <Label isRequired={props.isRequired} isHidden={isLabelHidden}>
        {label}
      </Label>
      <FieldGroup variant="pill">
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
