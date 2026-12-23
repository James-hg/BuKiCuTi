import type { Command, Reply } from "../game/core/commands";
import type { GameSnapshot } from "../game/core/snapshot";

/** Asks the game to do something. A refusal changes nothing. */
export type Dispatch = (command: Command) => Reply;

/** What every panel gets: what to show, and the way to ask for changes. */
export type PanelProps = Readonly<{ game: GameSnapshot; dispatch: Dispatch }>;
