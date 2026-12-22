// Based on DropdownItem in starters/tailwind/src/ListBox.tsx of adobe/react-spectrum, Apache-2.0 (see NOTICE.md).
// Changed: design tokens only, 44 px rows, a second line and an icon, and a bold label with a check mark for the
// selected option.
import { Check } from "lucide-react";
import { type ReactElement, use, useEffect } from "react";
import {
  ComboBoxStateContext,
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
  /** An icon or a Thumbnail before the text. */
  start?: Readonly<ReactElement>;
  /** A second line below the text. The row is then at least 60 px high. */
  description?: Content;
  isDisabled?: boolean;
  /** The language of the text when it differs from the page's, such as a language's own name. */
  lang?: string;
}> &
  Readonly<
    | { /** The text of the option. */ children: string; textValue?: string }
    | {
        children: Exclude<Content, string>;
        /** The text for typeahead and for the input after the option is chosen. */
        textValue: string;
      }
  >;

/** An option of a ComboBox or a Select. */
export function Option({
  children,
  lang,
  start,
  description,
  ...props
}: Readonly<OptionProps>) {
  return (
    <ListBoxItem
      textValue={typeof children === "string" ? children : undefined}
      {...props}
      className="selah-option"
      data-lines={description === undefined ? undefined : 2}
    >
      {({ isSelected }: Readonly<ListBoxItemRenderProps>) => (
        <>
          {start}
          <span className="selah-option-text">
            <span lang={lang} className="selah-option-label">
              {children}
            </span>
            {description === undefined ? null : (
              <span className="selah-option-description">{description}</span>
            )}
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
export function OptionList<T extends object>({
  variant = "default",
  ...props
}: Options<T> & Readonly<{ variant?: "default" | "hero" }>) {
  return (
    <Popover
      offset={variant === "hero" ? 10 : 4}
      // The list of the hero variant is as wide as its box. Padding would push it over the edge of a narrow screen, and
      // the page scroll that brings the focused option into view would then close the list.
      containerPadding={variant === "hero" ? 0 : undefined}
      className="selah-popover selah-option-popover"
      data-variant={variant}
    >
      <ListBox {...props} className="selah-option-list" />
      {variant === "hero" ? <FocusFirstOption /> : null}
    </Popover>
  );
}

// React Stately clears the focused key whenever the text changes, so the effect sets it again.
function FocusFirstOption() {
  const state = use(ComboBoxStateContext);
  const manager = state?.selectionManager;
  const first = state?.collection.getFirstKey() ?? null;
  const needsFocus =
    state?.isOpen === true && manager?.focusedKey == null && first !== null;
  useEffect(() => {
    if (needsFocus) manager?.setFocusedKey(first);
  }, [needsFocus, manager, first]);
  return null;
}
