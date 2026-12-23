import { useLocation } from "@tanstack/react-router";

type PanelState = Readonly<{ panel?: number; searched?: string }>;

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
