/** Where records are kept, each under a name. Every call may reject. */
export type SaveStore = Readonly<{
  /** Undefined if there is nothing under this name. */
  read(name: string): Promise<unknown>;
  /** All of the record or none of it. */
  write(name: string, record: unknown): Promise<void>;
  remove(name: string): Promise<void>;
}>;

const DATABASE = "buki";
const STORE = "saves";

/** The browser's IndexedDB. It is opened at the first use. */
export function indexedStore(): SaveStore {
  let opening: Promise<IDBDatabase> | null = null;

  const connect = () =>
    new Promise<IDBDatabase>((resolve, reject) => {
      // Where storage is blocked, this throws or fails.
      const request = indexedDB.open(DATABASE, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const database = request.result;
        // Closed under us, as when the player clears the site's data: open anew.
        database.onclose = () => (opening = null);
        resolve(database);
      };
    });

  const run = async <T>(mode: IDBTransactionMode, act: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
    opening ??= connect().catch((error: unknown) => {
      opening = null;
      throw error;
    });
    const database = await opening;
    return new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(STORE, mode);
      const request = act(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request.result);
      // A full disk aborts it, and what was there stays.
      transaction.onabort = () => reject(transaction.error);
      // At once, so that a tab being closed still gets its write through.
      transaction.commit();
    });
  };

  return {
    read: (name) => run("readonly", (store) => store.get(name)),
    write: async (name, record) => void (await run("readwrite", (store) => store.put(record, name))),
    remove: (name) => run("readwrite", (store) => store.delete(name)),
  };
}
