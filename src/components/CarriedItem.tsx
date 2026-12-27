import { foods } from "../game/content/foods";
import type { Portion } from "../game/kitchen/food";
import { weight } from "./format";
import styles from "./CarriedItem.module.css";

/** What is in hand, in words. */
export const carrying = ({ lot, grams }: Portion): string =>
  `Carrying ${foods[lot.foodId].name} · ${weight(grams)}`;

/** What is in hand, at the top of the view. Clicks pass through to the game. */
export function CarriedItem({ hands }: { hands: Portion }) {
  return <p className={styles.chip}>{carrying(hands)}</p>;
}
