"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { mountGame } from "@/game/renderer/mount";
import type { UiSnapshot } from "@/game/types";
import styles from "./GameView.module.css";
import { Prompt } from "./Prompt";

/**
 * Hosts the game canvas. React never renders into `.host`, which belongs to
 * Pixi. The status overlay is a sibling that CSS hides once a canvas is there.
 */
export function GameView() {
  const hostRef = useRef<HTMLDivElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [ui, setUi] = useState<UiSnapshot | null>(null);
  const gameRef = useRef<ReturnType<typeof mountGame> | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const game = mountGame(host, setError, setUi);
    gameRef.current = game;
    return () => {
      gameRef.current = null;
      game.dispose();
      setUi(null);
    };
  }, [attempt]);

  const activate = useCallback(() => {
    gameRef.current?.dispatch({ type: "interact" });
  }, []);

  const retry = () => {
    setError(null);
    setUi(null);
    setAttempt((current) => current + 1);
  };

  return (
    <main className={styles.root}>
      <div ref={hostRef} className={styles.host} data-testid="game-host" />
      <div className={styles.overlay}>
        <h1 className={styles.title}>BuKi</h1>
        {error === null ? (
          <p role="status">Opening the shop&hellip;</p>
        ) : (
          <>
            <p role="alert">{error}</p>
            <button type="button" className={styles.retry} onClick={retry}>
              Try again
            </button>
          </>
        )}
      </div>
      {/* Stays mounted, so a screen reader hears a prompt as it appears. */}
      <div aria-live="polite">
        {ui?.prompt && <Prompt site={ui.prompt} onActivate={activate} />}
      </div>
    </main>
  );
}
