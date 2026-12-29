import { Game } from "../game/core/game";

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

/** Stands in until S3-007: a new game every time, and nothing is written. */
export function browserKeeper(): Keeper {
  return {
    open: async () => ({ game: new Game(), awayMs: null, problem: null }),
    keep: async () => true,
    startOver: async () => {},
    close: () => {},
  };
}

/** What is left to say of a visit once the player has gone on with the game. */
export const goneOn = ({ problem }: Visit): Visit => ({
  awayMs: null,
  problem: problem === "unavailable" ? problem : null,
});
