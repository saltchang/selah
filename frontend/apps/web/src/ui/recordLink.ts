import { useLocation } from "@tanstack/react-router";

export type PanelState = Readonly<{
  /**
   * How many records the member opened in the side panel, one from another, with this one. Closing the panel leaves
   * them all. Absent on a page.
   */
  panel?: number;
  /** The text of the search whose results are under the side panel. Absent over the list. */
  searched?: string;
}>;

export type RecordLink = Readonly<{
  state: Readonly<{ panel: number; searched?: string }>;
  resetScroll: boolean;
}>;

/**
 * The options of a link that opens the `depth`-th record in the side panel, over the page as it is: the results of the
 * search for `searched`, or the list without it.
 */
export const inPanel = (depth: number, searched?: string): RecordLink => ({
  state: { panel: depth, ...(searched === undefined ? {} : { searched }) },
  resetScroll: false,
});

/** The options of a link from one record to another, which opens where the first one is: in the side panel or the page. */
export const useRecordLink = () => {
  const { panel, searched } = useLocation({
    select: ({ state }: Readonly<{ state: PanelState }>): PanelState => state,
  });
  return panel === undefined ? undefined : inPanel(panel + 1, searched);
};
