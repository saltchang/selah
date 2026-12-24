import type {
  OfflineStorage,
  SavedMusicWork,
} from "@selah/core/application/offline";
import type { Result } from "@selah/core/application/result";
import type { RecentVersion } from "@selah/core/domain/recentVersion";
import { undescribedVersion } from "@selah/core/domain/undescribedVersion";

const works = "works";
const scoreFiles = "score-files";
const recentVersions = "recent-versions";
/** The key of the only list in its store. */
const mine = "mine";
/** The key of how often the device deleted that list. Every tab reads it, because each can receive a late list. */
const deletions = "deletions";

const storageFailed: Result<never> = {
  ok: false,
  error: { kind: "storageFailed" },
};
const notFound: Result<never> = { ok: false, error: { kind: "notFound" } };

type Store = typeof works | typeof scoreFiles | typeof recentVersions;

const opened = (factory: () => IDBFactory): Promise<IDBDatabase> =>
  new Promise((resolve, reject) => {
    const request = factory().open("selah-offline", 2);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(works)) {
        request.result.createObjectStore(works, { keyPath: "work.id" });
        request.result.createObjectStore(scoreFiles);
      }
      request.result.createObjectStore(recentVersions);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

/** Runs `use` in one transaction over all the stores and resolves to its value once the transaction commits. */
const transaction = async <T>(
  factory: () => IDBFactory,
  mode: IDBTransactionMode,
  use: (store: (name: Store) => IDBObjectStore) => () => T,
): Promise<Result<T>> => {
  try {
    const db = await opened(factory);
    try {
      const tx = db.transaction([works, scoreFiles, recentVersions], mode);
      const value = use((name) => tx.objectStore(name));
      await new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error);
      });
      return { ok: true, value: value() };
    } finally {
      db.close();
    }
  } catch {
    return storageFailed;
  }
};

/** A copy that the device saved before versions had more than a number and score files lacks their other fields. */
const described = ({ work, versions }: SavedMusicWork): SavedMusicWork => ({
  work,
  versions: versions.map((version) => ({ ...undescribedVersion, ...version })),
});

const fileIdsOf = (saved: SavedMusicWork | undefined): readonly string[] =>
  saved?.versions.flatMap((version) =>
    version.scoreFiles.map(({ id }) => id),
  ) ?? [];

const deletionsIn = (read: Readonly<Pick<IDBRequest, "result">>): number =>
  (read.result as number | undefined) ?? 0;

const deleteList = (
  lists: Readonly<Pick<IDBObjectStore, "delete" | "get" | "put">>,
): void => {
  lists.delete(mine);
  const count = lists.get(deletions);
  count.onsuccess = () => lists.put(deletionsIn(count) + 1, deletions);
};

/**
 * The offline storage in the browser's IndexedDB, which the web client and the Tauri App share.
 * It keeps score files as `ArrayBuffer`: WebKit's private browsing cannot store a `Blob` in IndexedDB.
 */
export const indexedDbStorage = (
  // The default reads the global inside the transaction's try, so a browser without IndexedDB fails with storageFailed.
  factory: () => IDBFactory = () => indexedDB,
): OfflineStorage<Readonly<ArrayBuffer>> => ({
  save: (saved, files) =>
    transaction(factory, "readwrite", (store) => {
      const previous = store(works).get(saved.work.id);
      previous.onsuccess = () => {
        for (const id of fileIdsOf(
          previous.result as SavedMusicWork | undefined,
        ))
          store(scoreFiles).delete(id);
        store(works).put(saved);
        for (const [id, content] of files) store(scoreFiles).put(content, id);
      };
      return () => null;
    }),
  works: () =>
    transaction(factory, "readonly", (store) => {
      const all = store(works).getAll();
      return () => (all.result as SavedMusicWork[]).map(described);
    }),
  scoreFile: async (fileId) => {
    const read = await transaction(factory, "readonly", (store) => {
      const file = store(scoreFiles).get(fileId);
      return () => file.result as ArrayBuffer | undefined;
    });
    if (!read.ok) return read;
    return read.value === undefined
      ? notFound
      : { ok: true, value: read.value };
  },
  keepRecentVersions: () => {
    const asked = transaction(factory, "readonly", (store) => {
      const count = store(recentVersions).get(deletions);
      return () => deletionsIn(count);
    });
    return async (versions) => {
      const before = await asked;
      if (!before.ok) return before;
      return transaction(factory, "readwrite", (store) => {
        const lists = store(recentVersions);
        const count = lists.get(deletions);
        count.onsuccess = () => {
          if (deletionsIn(count) === before.value) lists.put(versions, mine);
        };
        return () => null;
      });
    };
  },
  recentVersions: async () => {
    const read = await transaction(factory, "readonly", (store) => {
      const kept = store(recentVersions).get(mine);
      return () => kept.result as readonly RecentVersion[] | undefined;
    });
    if (!read.ok) return read;
    return read.value === undefined
      ? notFound
      : { ok: true, value: read.value };
  },
  forgetRecentVersions: () =>
    transaction(factory, "readwrite", (store) => {
      deleteList(store(recentVersions));
      return () => null;
    }),
  clear: () =>
    transaction(factory, "readwrite", (store) => {
      store(works).clear();
      store(scoreFiles).clear();
      deleteList(store(recentVersions));
      return () => null;
    }),
});
