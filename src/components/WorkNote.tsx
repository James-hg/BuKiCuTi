import type { GameSnapshot, Work } from "../game/core/snapshot";
import styles from "./WorkNote.module.css";

const WORDS: Readonly<Record<Work["what"], string>> = {
  study: "Learning about the broth",
  studyStock: "Learning how much to keep",
  practise: "Cooking a practice batch",
  cookBroth: "Starting the broth",
  makeTray: "Portioning a tray",
  makeTea: "Making tea",
  wash: "Washing up",
};

/**
 * What the player is busy with, and how far along. It is always in the page, so
 * that a screen reader hears it fill. Clicks pass through.
 */
export function WorkNote({
  game: { work, now },
  onSheet = false,
}: Readonly<{ game: GameSnapshot; onSheet?: boolean }>) {
  return (
    <div role="status" className={onSheet ? styles.onSheet : undefined}>
      {work && (
        <div className={styles.note}>
          <p>{WORDS[work.what]}&hellip;</p>
          <div className={styles.track}>
            <div
              className={styles.bar}
              // The bar runs on to where it will be a minute from now.
              style={{ scale: `${Math.min(1, (now + 1 - work.from) / (work.until - work.from))} 1` }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
