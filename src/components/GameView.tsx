"use client";

import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { mountGame } from "@/game/renderer/mount";
import { CarriedItem } from "./CarriedItem";
import { FridgePanel } from "./FridgePanel";
import styles from "./GameView.module.css";
import { Prompt } from "./Prompt";
import { NO_UI, nextUi } from "./uiState";

/**
 * Hosts the game canvas. React never renders into `.host`, which belongs to
 * Pixi. The status overlay is a sibling that CSS hides once a canvas is there.
 */
export function GameView() {
  const hostRef = useRef<HTMLDivElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [{ ui, takeFocus }, update] = useReducer(nextUi, NO_UI);
  const gameRef = useRef<ReturnType<typeof mountGame> | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const game = mountGame(host, setError, (next) =>
      update({ type: "show", ui: next }),
    );
    gameRef.current = game;
    return () => {
      gameRef.current = null;
      game.dispose();
      update({ type: "reset" });
    };
  }, [attempt]);

  const activate = useCallback((focused: boolean) => {
    update({ type: "used", focused });
    gameRef.current?.dispatch({ type: "interact" });
  }, []);

  const closeFridge = () => gameRef.current?.dispatch({ type: "closeFridge" });
  const take = (shelf: string, lotId: string, grams: number) =>
    gameRef.current?.dispatch({ type: "take", shelf, lotId, grams });
  const putBack = (shelf: string) =>
    gameRef.current?.dispatch({ type: "putBack", shelf });

  const retry = () => {
    setError(null);
    update({ type: "reset" });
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
        {ui?.prompt && (
          <Prompt
            key={ui.prompt.id}
            site={ui.prompt}
            takeFocus={takeFocus}
            onActivate={activate}
          />
        )}
      </div>
      {ui?.carried && <CarriedItem carried={ui.carried} />}
      {ui?.fridge && (
        <FridgePanel
          fridge={ui.fridge}
          carried={ui.carried}
          onTake={take}
          onPutBack={putBack}
          onClose={closeFridge}
        />
      )}
    </main>
  );
}
