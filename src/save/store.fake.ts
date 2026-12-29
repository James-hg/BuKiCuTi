import type { SaveStore } from "./store";

/**
 * For tests: a store in memory, which copies as the browser's does. Set
 * `refused` for storage that is blocked, `full` for storage with no room.
 */
export function fakeStore() {
  const records = new Map<string, unknown>();
  const store = {
    records,
    refused: false,
    full: false,
    read: async (name: string) => {
      if (store.refused) throw new Error("refused");
      return structuredClone(records.get(name));
    },
    write: async (name: string, record: unknown) => {
      if (store.refused || store.full) throw new Error("no room");
      records.set(name, structuredClone(record));
    },
    remove: async (name: string) => {
      if (store.refused) throw new Error("refused");
      records.delete(name);
    },
  } satisfies SaveStore & Record<string, unknown>;
  return store;
}
