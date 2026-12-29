import { Game } from "../game/core/game";
import { saveGame } from "../game/core/save";
import { takeLock } from "./lock";
import { gameIn, openSaved, SAVE_NAME, type SaveRecord } from "./open";
import { newestOnly } from "./queue";
import { indexedStore, type SaveStore } from "./store";

/** What the player should know about their save, or null if all is well. */
export type SaveProblem = "unreadable" | "unavailable" | "openElsewhere" | null;

/** How the player comes back to the game. */
export type Visit = Readonly<{
  /** Real milliseconds since the last save. Null for a new game. */
  awayMs: number | null;
  problem: SaveProblem;
}>;

export type Opened = Visit & Readonly<{ game: Game }>;

/** Keeps the one game of this browser. */
export type Keeper = Readonly<{
  /** The saved game, or a new one. Never rejects. */
  open(): Promise<Opened>;
  /** Writes the game down. False if that could not be done. Never rejects. */
  keep(game: Game): Promise<boolean>;
  /** Forgets the save. This keeper writes nothing from then on. Never rejects. */
  startOver(): Promise<void>;
  /** Lets go of the save, also while it is still being opened. May be called twice. */
  close(): void;
}>;

/** What a keeper needs of the world around it. */
export type Around = Readonly<{
  store: SaveStore;
  /** Gives the function that lets the save go, or null if another tab has it. */
  lock(): Promise<(() => void) | null>;
  /** Real time in milliseconds. */
  now(): number;
  /** For a new game. */
  seed(): number;
}>;

export function makeKeeper({ store, lock, now, seed }: Around): Keeper {
  let letGo: (() => void) | null = null;
  let closed = false;
  /** True once this keeper has the save to itself and knows what is in it. */
  let writable = false;
  /** Done once everything asked to be written has been. */
  let written: Promise<boolean> = Promise.resolve(true);
  const newGame = () => new Game(seed());

  const write = newestOnly(async (record: SaveRecord) => {
    try {
      await store.write(SAVE_NAME, record);
      return true;
    } catch {
      return false;
    }
  });

  const keep = async (game: Game): Promise<boolean> => {
    if (!writable) return false;
    // The game never changes what it has handed out, so this moment may wait.
    written = write({ savedAt: now(), data: saveGame(game) });
    return written;
  };

  return {
    async open() {
      const release = await lock();
      // Closed while it waited: the lock goes to whoever opens next.
      if (closed) {
        release?.();
        return { game: newGame(), awayMs: null, problem: null };
      }
      if (!release) {
        // Shown behind the pause screen, and never run or written.
        const game = gameIn(await store.read(SAVE_NAME).catch(() => undefined));
        return { game: game ?? newGame(), awayMs: null, problem: "openElsewhere" };
      }
      letGo = release;
      const opened = await openSaved(store, now(), newGame);
      writable = !closed && opened.problem !== "unavailable";
      // A new game is written down at once. Chrome drops a write made as a page
      // goes away if the database has never been written to.
      if (writable && opened.awayMs === null) void keep(opened.game);
      return opened;
    },

    keep,

    async startOver() {
      if (!writable) return;
      writable = false;
      await written;
      await store.remove(SAVE_NAME).catch(() => {});
    },

    close() {
      closed = true;
      writable = false;
      void written.then(() => letGo?.());
    },
  };
}

/** The keeper of the running game: IndexedDB, and one tab at a time. */
export function browserKeeper(): Keeper {
  return makeKeeper({
    store: indexedStore(),
    lock: () => takeLock(navigator.locks),
    now: Date.now,
    seed: () => crypto.getRandomValues(new Uint32Array(1))[0],
  });
}

/** What is left to say of a visit once the player has gone on with the game. */
export const goneOn = ({ problem }: Visit): Visit => ({
  awayMs: null,
  problem: problem === "unavailable" ? problem : null,
});
