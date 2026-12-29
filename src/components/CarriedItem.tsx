import { conditionOf, type Portion } from "../game/kitchen/food";
import type { GameSnapshot } from "../game/core/snapshot";
import { weight } from "./format";
import { lotName } from "./lotText";
import styles from "./CarriedItem.module.css";

/** What is in hand, in words. */
export const carrying = (hands: Portion): string =>
  `Carrying ${lotName(hands.lot)} · ${weight(hands.grams)} · ${conditionOf(hands)}`;

/** What is in hand, at the top of the view. Clicks pass through to the game. */
export function CarriedItem({ game: { hands } }: { game: GameSnapshot }) {
  return hands && <p className={styles.chip}>{carrying(hands)}</p>;
}
