import { useLocation } from "@tanstack/react-router";
import type { SearchParams } from "./searchParams";

export type PanelState = Readonly<{
  /**
   * How many records the member opened in the side panel, one from another, with this one. Closing the panel leaves
   * them all. Absent on a page.
   */
  panel?: number;
  /** The search under the side panel. Absent over the list of all the works. */
  under?: SearchParams;
}>;

export type RecordLink = Readonly<{
  state: Readonly<{ panel: number; under?: SearchParams }>;
  resetScroll: boolean;
}>;

/**
 * The options of a link that opens the `depth`-th record in the side panel, over the page as it is: the results of
 * the search `under`, or all the works without it.
 */
export const inPanel = (depth: number, under?: SearchParams): RecordLink => ({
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
