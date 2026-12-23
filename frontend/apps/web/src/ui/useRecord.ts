import type { SavedMusicWork } from "@selah/core/application/offline";
import { useQuery } from "@tanstack/react-query";
import { isKind } from "./errors";
import type { OfflineActions } from "./Offline";
import { savedMusicWorksQuery, useRetry } from "./queries";
import { useOnline } from "./useOnline";

export interface FoundRecord<Kept, Copy> {
  readonly details: Kept | null;
  /** The copy on the device, read when the server cannot be reached. */
  readonly saved: Copy | null;
  readonly isPending: boolean;
  readonly error: Readonly<Error> | null;
  /** False while the device has no network. */
  readonly online: boolean;
  /** True without a network and while the server cannot be reached. */
  readonly isOffline: boolean;
  readonly retry: () => void;
}

/** One record from the server, or its copy from the works on the device. */
export const useRecord = <Kept, Copy extends object>(
  server: Readonly<{
    data: Kept | undefined;
    error: Readonly<Error> | null;
    isPending: boolean;
  }>,
  works: OfflineActions["works"],
  copyIn: (works: readonly SavedMusicWork[]) => Copy | undefined,
): FoundRecord<Kept, Copy> => {
  const online = useOnline();
  const unreachable = isKind(server.error, "unavailable");
  const device = useQuery({
    ...savedMusicWorksQuery(works),
    enabled: unreachable && server.data === undefined,
  });
  return {
    details: server.data ?? null,
    saved: (device.data && copyIn(device.data)) ?? null,
    isPending: server.isPending || device.isLoading,
    error:
      server.data === undefined ? (device.error ?? server.error) : server.error,
    online,
    isOffline: !online || unreachable,
    retry: useRetry(),
  };
};
