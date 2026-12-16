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
  type TabRenderProps,
  type TabsProps as AriaTabsProps,
} from "react-aria-components";
import { tv } from "tailwind-variants";
import type { Content } from "./content";
import { focusRing } from "./focusRing";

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
      <AriaTabs {...props} className="flex flex-col gap-4 font-sans" />
    </VariantContext>
  );
}

// shortcut: a tab list that overflows scrolls without a fade at its edges, because the design lint has no token for
// the fade; add one when a screen has more tabs than fit.
const tabList = tv({
  base: "flex max-w-full overflow-x-auto",
  variants: {
    variant: {
      // The bottom line is drawn inside the list: overflow-x-auto clips a tab that overlaps a border of the list.
      underline:
        "relative isolate gap-1 after:absolute after:inset-x-0 after:bottom-0 after:-z-1 after:border-b after:border-line",
      segmented: "w-fit gap-1 rounded-md bg-paper-soft p-1",
    },
  },
});

export type TabListProps = Pick<
  AriaTabListProps<object>,
  "aria-label" | "aria-labelledby"
> &
  Readonly<{ children: Content }>;

export function TabList(props: Readonly<TabListProps>) {
  const variant = useContext(VariantContext);
  return <AriaTabList {...props} className={tabList({ variant })} />;
}

const tab = tv({
  extend: focusRing,
  base: "relative isolate flex h-hit-min flex-none cursor-default items-center justify-center px-4 text-fs-sm font-medium text-ink-mute transition selected:text-ink hover:text-ink disabled:opacity-50 forced-colors:disabled:text-[GrayText]",
  variants: {
    variant: {
      underline: "-outline-offset-2 pressed:bg-pressed",
      segmented: "min-w-hit-min rounded-sm hover:bg-hover pressed:bg-pressed",
    },
  },
});

const indicator = tv({
  base: "absolute motion-safe:transition",
  variants: {
    variant: {
      underline: "inset-x-0 bottom-0 border-b-2 border-ink",
      segmented:
        "inset-0 -z-1 rounded-sm border border-line bg-card shadow-card",
    },
  },
});

export type TabProps = Pick<AriaTabProps, "id" | "isDisabled"> &
  Readonly<{ children: Content }>;

export function Tab({ children, ...props }: Readonly<TabProps>) {
  const variant = useContext(VariantContext);
  return (
    <AriaTab
      {...props}
      className={(renderProps: Readonly<TabRenderProps>) =>
        tab({ ...renderProps, variant })
      }
    >
      {children}
      <SelectionIndicator className={indicator({ variant })} />
    </AriaTab>
  );
}

const panel = tv({ extend: focusRing, base: "text-fs-md text-ink" });

export type TabPanelProps = Pick<AriaTabPanelProps, "id" | "shouldForceMount"> &
  Readonly<{ children: Content }>;

export function TabPanel(props: Readonly<TabPanelProps>) {
  return <AriaTabPanel {...props} className={panel} />;
}
