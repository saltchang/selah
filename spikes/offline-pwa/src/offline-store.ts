// Stores score files as Blobs in IndexedDB. The web app and the Tauri App use the same store.
const DB = "selah-offline";
const STORE = "score-files";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const request = action(db.transaction(STORE, mode).objectStore(STORE));
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      }),
  );
}

export const saveScore = (key: string, file: Blob) => run("readwrite", (s) => s.put(file, key));
export const readScore = (key: string) => run<Blob | undefined>("readonly", (s) => s.get(key));
export const scoreKeys = () => run<IDBValidKey[]>("readonly", (s) => s.getAllKeys());
