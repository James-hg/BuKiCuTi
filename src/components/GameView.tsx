"use client";

import styles from "./GameView.module.css";

/**
 * Full-viewport host for the game. S1-002 mounts the Pixi canvas into `.stage`;
 * until then it shows the loading surface.
 */
export function GameView() {
  return (
    <main className={styles.root}>
      <div className={styles.stage} data-testid="game-stage">
        <div className={styles.loading} role="status" aria-live="polite">
          <h1 className={styles.title}>BuKi</h1>
          <p className={styles.subtitle}>Opening the shop&hellip;</p>
        </div>
      </div>
    </main>
  );
}
