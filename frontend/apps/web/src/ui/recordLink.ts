import { useLocation } from "@tanstack/react-router";

/** The options of a link that opens the `depth`-th record in the side panel, over the page as it is. */
export const inPanel = (depth: number) => ({
  state: { panel: depth },
  resetScroll: false,
});

/** The options of a link from one record to another, which opens where the first one is: in the side panel or the page. */
export const useRecordLink = () => {
  const depth = useLocation({
    select: ({ state }: Readonly<{ state: Readonly<{ panel?: number }> }>) =>
      state.panel,
  });
  return depth === undefined ? undefined : inPanel(depth + 1);
};
