// Based on DropdownItem in starters/tailwind/src/ListBox.tsx of adobe/react-spectrum, Apache-2.0 (see NOTICE.md).
// Changed: design tokens only, 44 px rows, and a bold label with a check mark for the selected option.
import { Check } from "lucide-react";
import type { ReactElement } from "react";
import {
  ListBox,
  ListBoxItem,
  Popover,
  type Key,
  type ListBoxItemRenderProps,
} from "react-aria-components";
import type { Content } from "./content";
import { Icon } from "./Icon";

export type OptionProps = Readonly<{
  /** The value that `onSelectionChange` gives when the option is chosen. */
  id: Key;
  /** The text of the option. */
  children: string;
  isDisabled?: boolean;
  /** The language of the text when it differs from the page's, such as a language's own name. */
  lang?: string;
}>;

/** An option of a ComboBox or a Select. */
export function Option({ children, lang, ...props }: Readonly<OptionProps>) {
  return (
    <ListBoxItem {...props} textValue={children} className="selah-option">
      {({ isSelected }: Readonly<ListBoxItemRenderProps>) => (
        <>
          <span lang={lang} className="selah-option-label">
            {children}
          </span>
          {isSelected ? <Icon icon={Check} /> : null}
        </>
      )}
    </ListBoxItem>
  );
}

/** The options of a ComboBox or a Select: Option elements, or a function that returns an Option for each item. */
export type Options<T extends object> = Readonly<{
  items?: readonly T[];
  children: Content | ((item: Readonly<T>) => Readonly<ReactElement>);
}>;

/** The popover that a ComboBox or a Select opens with its options. */
export function OptionList<T extends object>(props: Options<T>) {
  return (
    <Popover offset={4} className="selah-popover selah-option-popover">
      <ListBox {...props} className="selah-option-list" />
    </Popover>
  );
}
