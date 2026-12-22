// Based on starters/tailwind/src/Tabs.tsx of adobe/react-spectrum, Apache-2.0 (see NOTICE.md).
// Changed: the `underline` and `segmented` variants of the design system's component list, with design tokens only;
// a tab is 44 px high and the tab list scrolls instead of wrapping; no vertical orientation, TabPanels, className or
// style.
import { createContext, useContext } from "react";
import {
  SelectionIndicator,
  Tab as AriaTab,
  TabList as AriaTabList,
  TabPanel as AriaTabPanel,
  Tabs as AriaTabs,
  type Key,
  type TabListProps as AriaTabListProps,
  type TabPanelProps as AriaTabPanelProps,
  type TabProps as AriaTabProps,
  type TabsProps as AriaTabsProps,
} from "react-aria-components";
import type { Content } from "./content";

type Variant = "underline" | "segmented";
const VariantContext = createContext<Variant>("underline");

export type TabsProps = Pick<
  AriaTabsProps,
  | "selectedKey"
  | "defaultSelectedKey"
  | "onSelectionChange"
  | "isDisabled"
  | "keyboardActivation"
> &
  Readonly<{
    children: Content;
    disabledKeys?: readonly Key[];
    /**
     * - `underline`: tabs over a section, with a line under the selected tab.
     * - `segmented`: tabs on a track, with the selected tab raised on a card.
     * @default 'underline'
     */
    variant?: Variant;
  }>;

export function Tabs({ variant = "underline", ...props }: Readonly<TabsProps>) {
  return (
    <VariantContext value={variant}>
      <AriaTabs {...props} className="selah-tabs" />
    </VariantContext>
  );
}

// shortcut: a tab list that overflows scrolls without a fade at its edges, because no token exists for
// the fade; add one when a screen has more tabs than fit.
export type TabListProps = Pick<
  AriaTabListProps<object>,
  "aria-label" | "aria-labelledby"
> &
  Readonly<{ children: Content }>;

export function TabList(props: Readonly<TabListProps>) {
  const variant = useContext(VariantContext);
  return (
    <AriaTabList {...props} className="selah-tab-list" data-variant={variant} />
  );
}

export type TabProps = Pick<AriaTabProps, "id" | "isDisabled"> &
  Readonly<{ children: Content }>;

export function Tab({ children, ...props }: Readonly<TabProps>) {
  const variant = useContext(VariantContext);
  return (
    <AriaTab {...props} className="selah-tab" data-variant={variant}>
      {children}
      <SelectionIndicator className="selah-tab-indicator" />
    </AriaTab>
  );
}

export type TabPanelProps = Pick<AriaTabPanelProps, "id" | "shouldForceMount"> &
  Readonly<{ children: Content }>;

export function TabPanel(props: Readonly<TabPanelProps>) {
  return <AriaTabPanel {...props} className="selah-tab-panel" />;
}
