import type { Game } from "../game/core/game";
import { loadGame, type GameData } from "../game/core/save";
import type { Opened, SaveProblem } from "./keeper";
import type { SaveStore } from "./store";

/** The name of the one game's record. */
export const SAVE_NAME = "game";

/** A save as it is stored. `savedAt` is the real time, in milliseconds. */
export type SaveRecord = Readonly<{ savedAt: number; data: GameData }>;

/** The game in this record, or null if it holds none that can be read. */
export const gameIn = (record: unknown): Game | null =>
  loadGame((record as Partial<SaveRecord> | null | undefined)?.data);

/**
 * Chooses what to open: the saved game, or a new one. A save that cannot be read
 * is put aside under another name, and that is all this ever writes.
 */
export async function openSaved(store: SaveStore, now: number, newGame: () => Game): Promise<Opened> {
  const fresh = (problem: SaveProblem): Opened => ({ game: newGame(), awayMs: null, problem });
  try {
    const record = await store.read(SAVE_NAME);
    if (record === undefined) return fresh(null);
    const game = gameIn(record);
    if (game) {
      const away = now - (record as SaveRecord).savedAt;
      // A clock set back, or a time that is no number, counts as no time away.
      return { game, awayMs: away > 0 ? away : 0, problem: null };
    }
    await store.write(`unreadable-${now}`, record);
    await store.remove(SAVE_NAME);
    return fresh("unreadable");
  } catch {
    // Storage is refused, or too full to put the save aside. It stays as it is.
    return fresh("unavailable");
  }
}
