// Based on starters/tailwind/src/Disclosure.tsx of adobe/react-spectrum, Apache-2.0 (see NOTICE.md).
// Changed: the header's button is 44 px high and uses design tokens only; adds DisclosureGroup; no className or
// style.
import { ChevronRight } from "lucide-react";
import {
  Button,
  Disclosure as AriaDisclosure,
  DisclosureGroup as AriaDisclosureGroup,
  DisclosurePanel as AriaDisclosurePanel,
  Heading,
  type DisclosureGroupProps as AriaDisclosureGroupProps,
  type DisclosureProps as AriaDisclosureProps,
  type Key,
} from "react-aria-components";
import { tv } from "tailwind-variants";
import type { Content } from "./content";
import { focusRing } from "./focusRing";

export type DisclosureProps = Pick<
  AriaDisclosureProps,
  "id" | "isDisabled" | "isExpanded" | "defaultExpanded" | "onExpandedChange"
> &
  Readonly<{ children: Content }>;

export function Disclosure(props: Readonly<DisclosureProps>) {
  return (
    <AriaDisclosure
      {...props}
      className="group border-b border-line font-sans text-ink"
    />
  );
}

const trigger = tv({
  extend: focusRing,
  base: "flex min-h-hit-min w-full cursor-default items-center gap-2 px-2 text-start text-fs-md font-medium text-ink transition -outline-offset-2 hover:bg-hover pressed:bg-pressed disabled:opacity-50 forced-colors:disabled:text-[GrayText]",
});

export type DisclosureHeaderProps = Readonly<{
  children: Content;
  /**
   * The heading level of the header.
   * @default 3
   */
  level?: 2 | 3 | 4;
}>;

export function DisclosureHeader({
  children,
  level = 3,
}: Readonly<DisclosureHeaderProps>) {
  return (
    <Heading level={level} className="m-0">
      <Button slot="trigger" className={trigger}>
        <ChevronRight
          aria-hidden
          strokeWidth={1.5}
          className="size-5 shrink-0 text-ink-mute transition-transform group-expanded:rotate-90 motion-reduce:transition-none"
        />
        {children}
      </Button>
    </Heading>
  );
}

// shortcut: the panel opens without a height animation, because the design lint allows no arbitrary height or
// transition property; add a motion token for it when the prototype animates the panel.
export type DisclosurePanelProps = Readonly<{ children: Content }>;

export function DisclosurePanel({ children }: Readonly<DisclosurePanelProps>) {
  return (
    <AriaDisclosurePanel className="overflow-clip">
      <div className="px-2 pb-3 pl-9">{children}</div>
    </AriaDisclosurePanel>
  );
}

export type DisclosureGroupProps = Pick<
  AriaDisclosureGroupProps,
  "allowsMultipleExpanded" | "isDisabled" | "onExpandedChange"
> &
  Readonly<{
    children: Content;
    expandedKeys?: readonly Key[];
    defaultExpandedKeys?: readonly Key[];
  }>;

/** A group of Disclosures. With `allowsMultipleExpanded`, more than one can be expanded at a time. */
export function DisclosureGroup(props: Readonly<DisclosureGroupProps>) {
  return <AriaDisclosureGroup {...props} className="flex flex-col" />;
}
