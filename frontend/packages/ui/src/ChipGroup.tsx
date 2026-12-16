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
import { tv } from "tailwind-variants";
import type { Content } from "./content";
import { focusRing } from "./focusRing";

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
  }>;

export function ChipGroup({ children, ...props }: Readonly<ChipGroupProps>) {
  return (
    <TagGroup {...props} className="font-sans">
      <TagList className="flex flex-wrap gap-2">{children}</TagList>
    </TagGroup>
  );
}

const chip = tv({
  extend: focusRing,
  base: "relative flex h-9 min-w-hit-min cursor-default items-center justify-center gap-1.5 rounded-full border px-3 text-fs-2xs font-medium transition before:absolute before:-inset-y-1.25 before:-inset-x-px pressed:scale-pressed motion-reduce:pressed:scale-100 disabled:opacity-50 forced-colors:disabled:text-[GrayText]",
  variants: {
    isSelected: {
      false: "border-ink-faint text-ink-soft hover:bg-hover pressed:bg-pressed",
      true: "border-primary bg-primary font-semibold text-on-primary hover:bg-primary-hover forced-colors:border-[Highlight]",
    },
  },
});

export type ChipProps = Pick<TagProps, "id" | "isDisabled"> &
  Readonly<{ children: string }>;

export function Chip({ children, ...props }: Readonly<ChipProps>) {
  return (
    <Tag textValue={children} {...props} className={chip}>
      {({ isSelected }: Readonly<TagRenderProps>) => (
        <>
          {isSelected ? (
            <Check aria-hidden className="size-4" strokeWidth={2} />
          ) : null}
          {children}
        </>
      )}
    </Tag>
  );
}
