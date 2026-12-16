import { infiniteQueryOptions } from "@tanstack/react-query";
import { LoadError } from "./errors";
import type { ListMusicWorks } from "./MusicWorkList";

export const musicWorksKey = ["music-works"];

/** The pages of the music work list, which the home route loads before the list's code. */
export const musicWorksQuery = (list: ListMusicWorks) =>
  infiniteQueryOptions({
    queryKey: musicWorksKey,
    queryFn: async ({ pageParam }: Readonly<{ pageParam: string | null }>) => {
      const result = await list(pageParam);
      if (!result.ok) throw new LoadError(result.error);
      return result.value;
    },
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
  });
