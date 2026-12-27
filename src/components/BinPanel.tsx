"use client";

import { useLayoutEffect, useRef, useState } from "react";
import type { GameSnapshot } from "../game/core/snapshot";
import { conditionOf } from "../game/kitchen/food";
import { carrying } from "./CarriedItem";
import { weight } from "./format";
import { ignoreHeldEnter } from "./keys";
import { lotName } from "./lotText";
import type { Dispatch, PanelProps } from "./panels";
import { Sheet } from "./Sheet";
import styles from "./BinPanel.module.css";

/**
 * Throws away what is in hand, and says what to announce. Null when the game
 * refuses. `game` is the snapshot from before.
 */
export function throwAway(game: GameSnapshot, dispatch: Dispatch): string | null {
  if (!dispatch({ type: "put", to: "bin" }).ok) return null;
  // Accepted, so there was food in hand.
  const { lot, grams } = game.hands!;
  return `Threw away ${weight(grams)} of ${lotName(lot)}`;
}

/** The open bin. Nothing put in it comes out again. */
export function BinPanel({ game, dispatch }: PanelProps) {
  const { hands, report } = game;
  const [said, setSaid] = useState("");
  const bodyRef = useRef<HTMLDivElement>(null);
  const thrown = useRef(false);
  const fresh = hands !== null && conditionOf(hands) === "Fresh";

  // The button pressed has just gone, and Close is the only one left. It is the
  // sheet's own, and the last in it.
  useLayoutEffect(() => {
    if (!thrown.current) return;
    thrown.current = false;
    const buttons = bodyRef.current!.closest("dialog")!.querySelectorAll("button");
    buttons[buttons.length - 1].focus();
  }, [game]);

  return (
    <Sheet
      title="Bin"
      closeLabel="Close"
      onClose={() => dispatch({ type: "closePanel" })}
      header={
        // Stays in the dialog, so a screen reader hears each change.
        <p className={styles.hand} role="status">
          {hands ? carrying(hands) : said}
        </p>
      }
    >
      <div ref={bodyRef}>
        {hands ? (
          <button
            type="button"
            className={styles.throw}
            aria-label={`Throw away ${weight(hands.grams)} of ${lotName(hands.lot)}${fresh ? ". It is still fresh" : ""}`}
            // The second click of a double click is not meant for this.
            onClick={(event) => {
              if (event.detail >= 2) return;
              const next = throwAway(game, dispatch);
              if (next === null) return;
              setSaid(next);
              thrown.current = true;
            }}
            onKeyDown={ignoreHeldEnter}
          >
            <span>{`Throw away ${weight(hands.grams)}`}</span>
            {fresh && <span className={styles.fresh}>It is still fresh</span>}
          </button>
        ) : (
          <p className={styles.note}>
            Your hands are empty. Bring here what you want to throw away.
          </p>
        )}
        <p className={styles.note}>{`Thrown away so far: ${weight(report.binnedGrams)}`}</p>
      </div>
    </Sheet>
  );
}
