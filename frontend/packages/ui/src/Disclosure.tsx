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
import type { Content } from "./content";

export type DisclosureProps = Pick<
  AriaDisclosureProps,
  "id" | "isDisabled" | "isExpanded" | "defaultExpanded" | "onExpandedChange"
> &
  Readonly<{ children: Content }>;

export function Disclosure(props: Readonly<DisclosureProps>) {
  return <AriaDisclosure {...props} className="selah-disclosure" />;
}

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
    <Heading level={level} className="selah-disclosure-heading">
      <Button slot="trigger" className="selah-disclosure-trigger">
        <ChevronRight
          aria-hidden
          strokeWidth={1.5}
          className="selah-disclosure-chevron"
        />
        {children}
      </Button>
    </Heading>
  );
}

// shortcut: the panel opens without a height animation; add one when the prototype animates the panel.
export type DisclosurePanelProps = Readonly<{ children: Content }>;

export function DisclosurePanel({ children }: Readonly<DisclosurePanelProps>) {
  return (
    <AriaDisclosurePanel className="selah-disclosure-panel">
      <div className="selah-disclosure-content">{children}</div>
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
  return <AriaDisclosureGroup {...props} className="selah-disclosure-group" />;
}
