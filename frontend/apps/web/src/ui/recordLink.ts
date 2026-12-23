import { useLocation } from "@tanstack/react-router";

/** What the library lists in place of all the works: the results of a search, or the works with a theme. */
export type Listed = Readonly<{ q: string } | { theme: string }>;

export type PanelState = Readonly<{
  /**
   * How many records the member opened in the side panel, one from another, with this one. Closing the panel leaves
   * them all. Absent on a page.
   */
  panel?: number;
  /** What the page under the side panel lists. Absent over the list of all the works. */
  under?: Listed;
}>;

export type RecordLink = Readonly<{
  state: Readonly<{ panel: number; under?: Listed }>;
  resetScroll: boolean;
}>;

/**
 * The options of a link that opens the `depth`-th record in the side panel, over the page as it is: what `under`
 * lists, or all the works without it.
 */
export const inPanel = (depth: number, under?: Listed): RecordLink => ({
  state: { panel: depth, ...(under === undefined ? {} : { under }) },
  resetScroll: false,
});

/** The options of a link from one record to another, which opens where the first one is: in the side panel or the page. */
export const useRecordLink = () => {
  const { panel, under } = useLocation({
    select: ({ state }: Readonly<{ state: PanelState }>): PanelState => state,
  });
  return panel === undefined ? undefined : inPanel(panel + 1, under);
};
