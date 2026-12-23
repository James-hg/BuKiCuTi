import type { GameSnapshot } from "../game/core/snapshot";
import { dollars, timeOfDay } from "./format";
import styles from "./StatusBar.module.css";

/** The shown time moves in steps of this many minutes, so it is calm to look at. */
const STEP_MIN = 5;

/**
 * The day, the time and the cash. Clicks pass through to the game. Not a live
 * region: a screen reader must not be told each time the clock moves.
 */
export function StatusBar({ game }: { game: GameSnapshot }) {
  const { day, minuteOfDay, cashCents } = game;
  return (
    <div className={styles.bar}>
      <p>{`Day ${day} · ${timeOfDay(minuteOfDay - (minuteOfDay % STEP_MIN))}`}</p>
      <p>{dollars(cashCents)}</p>
    </div>
  );
}
