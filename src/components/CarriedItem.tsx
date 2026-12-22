import type { Carried } from "../game/core/stock";
import styles from "./CarriedItem.module.css";

/** What is in hand, at the top of the view. Clicks pass through to the game. */
export function CarriedItem({ carried }: { carried: Carried }) {
  return (
    <p className={styles.chip}>
      {`Carrying ${carried.label} · ${carried.grams} g`}
    </p>
  );
}
