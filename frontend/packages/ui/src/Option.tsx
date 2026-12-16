// Based on DropdownItem in starters/tailwind/src/ListBox.tsx of adobe/react-spectrum, Apache-2.0 (see NOTICE.md).
// Changed: design tokens only, 44 px rows, and a bold label with a check mark for the selected option.
import { Check } from "lucide-react";
import type { ReactElement } from "react";
import {
  ListBox,
  ListBoxItem,
  type Key,
  type ListBoxItemRenderProps,
} from "react-aria-components";
import { tv } from "tailwind-variants";
import type { Elements } from "./elements";
import { Icon } from "./Icon";

export type OptionProps = Readonly<{
  /** The value that `onSelectionChange` gives when the option is chosen. */
  id: Key;
  /** The text of the option. */
  children: string;
  isDisabled?: boolean;
}>;

const option = tv({
  base: "flex min-h-hit-min cursor-default items-center gap-2 rounded-sm px-3 font-sans text-fs-md text-ink outline-0 select-none forced-color-adjust-none",
  variants: {
    isFocused: {
      true: "bg-hover forced-colors:bg-[Highlight] forced-colors:text-[HighlightText]",
    },
    isPressed: { true: "bg-pressed" },
    isSelected: { true: "font-semibold" },
    isDisabled: { true: "opacity-50 forced-colors:text-[GrayText]" },
  },
});

/** An option of a ComboBox or a Select. */
export function Option({ children, ...props }: Readonly<OptionProps>) {
  return (
    <ListBoxItem
      {...props}
      textValue={children}
      className={(renderProps: Readonly<ListBoxItemRenderProps>) =>
        option(renderProps)
      }
    >
      {({ isSelected }: Readonly<ListBoxItemRenderProps>) => (
        <>
          <span className="flex-1 truncate">{children}</span>
          {isSelected ? <Icon icon={Check} /> : null}
        </>
      )}
    </ListBoxItem>
  );
}

/** The options of a ComboBox or a Select: Option elements, or a function that returns an Option for each item. */
export type Options<T extends object> = Readonly<{
  items?: readonly T[];
  children: Elements | ((item: Readonly<T>) => Readonly<ReactElement>);
}>;

export function OptionList<T extends object>(props: Options<T>) {
  return <ListBox {...props} className="p-1 outline-0" />;
}
