// Based on starters/tailwind/src/TagGroup.tsx of adobe/react-spectrum, Apache-2.0 (see NOTICE.md).
// Changed: named ChipGroup and Chip; a selected chip has a check icon besides its color, with design tokens only; a
// transparent area makes a chip's hit target 44 px high; no colors, label, description, error message, removing,
// className or style.
import { Check } from "lucide-react";
import {
  Tag,
  TagGroup,
  TagList,
  type Key,
  type TagGroupProps,
  type TagProps,
  type TagRenderProps,
} from "react-aria-components";
import type { Content } from "./content";

export type ChipGroupProps = Pick<
  TagGroupProps,
  "selectionMode" | "disallowEmptySelection" | "onSelectionChange"
> &
  Readonly<{
    /** The name a screen reader reads for the group, such as "Filters". */
    "aria-label": string;
    children: Content;
    selectedKeys?: readonly Key[];
    defaultSelectedKeys?: readonly Key[];
    disabledKeys?: readonly Key[];
    /**
     * - `solid`: chips that filter what the screen shows.
     * - `dashed`: chips that a member may add to a search, such as the quick filters of the home page.
     * @default 'solid'
     */
    variant?: "solid" | "dashed";
  }>;

export function ChipGroup({
  children,
  variant = "solid",
  ...props
}: Readonly<ChipGroupProps>) {
  return (
    <TagGroup {...props} className="selah-chip-group">
      <TagList className="selah-chip-list" data-variant={variant}>
        {children}
      </TagList>
    </TagGroup>
  );
}

export type ChipProps = Pick<TagProps, "id" | "isDisabled"> &
  Readonly<{ children: string }>;

export function Chip({ children, ...props }: Readonly<ChipProps>) {
  return (
    <Tag textValue={children} {...props} className="selah-chip">
      {({ isSelected }: Readonly<TagRenderProps>) => (
        <>
          {isSelected ? (
            <Check
              aria-hidden
              className="selah-icon"
              data-size="small"
              strokeWidth={2}
            />
          ) : null}
          {children}
        </>
      )}
    </Tag>
  );
}
