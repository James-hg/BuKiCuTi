"use client";

import { useId, useLayoutEffect, useRef } from "react";
import { STUDY_TIME } from "../game/content/service";
import { when } from "./format";
import { ignoreHeldEnter } from "./keys";
import type { PanelProps } from "./panels";
import { useKeptFocus } from "./StovePanel.focus";
import styles from "./BookPanel.module.css";

/** The same lesson as Grandpa's page, in the market cook's words. */
export const COOK_SAYS =
  "Your grandpa's broth? Onions first, cut thick, and brown them till they're dark. " +
  "No bone goes near that pot before they're brown, you hear? Then your beef bones. " +
  "Cold water over the lot. Then turn it down and leave it to simmer. " +
  "He thought nobody was watching!";

/**
 * On the order sheet, by the telephone: the other way to learn the broth.
 * Nothing at all once the handbook has taught it.
 */
export function CookCall({ game, dispatch }: PanelProps) {
  const kept = useKeptFocus();
  const timeId = useId();
  const { taughtBy } = game.recipe;
  const calling = game.work?.what === "study";
  // Still on the line: what the cook says is written down once they hang up.
  const toCall = taughtBy === null || (taughtBy === "cook" && calling);

  // As the call starts and ends, bring it clear of the work note and into view.
  const wasCalling = useRef(calling);
  useLayoutEffect(() => {
    if (calling === wasCalling.current) return;
    wasCalling.current = calling;
    kept.current?.firstElementChild?.scrollIntoView({ block: "nearest" });
  }, [calling, kept]);

  return (
    <div ref={kept} role="status">
      {toCall ? (
        <section className={styles.page} data-busy={calling}>
          <h3 className={styles.heading}>Grandpa&rsquo;s broth</h3>
          <button
            type="button"
            className={styles.action}
            aria-disabled={game.work !== null}
            aria-describedby={timeId}
            // The second click of a double click is not a second call.
            onClick={(event) => {
              if (event.detail < 2) dispatch({ type: "study" });
            }}
            onKeyDown={ignoreHeldEnter}
          >
            {`Call the market cook, ${STUDY_TIME} min`}
          </button>
          <p id={timeId}>
            {calling
              ? `On the telephone until ${when(game.now, game.work!.until)}.`
              : "The cook may know how it begins."}
          </p>
        </section>
      ) : (
        taughtBy === "cook" && (
          <section className={styles.page}>
            <h3 className={styles.heading}>The market cook said</h3>
            <blockquote>&ldquo;{COOK_SAYS}&rdquo;</blockquote>
          </section>
        )
      )}
    </div>
  );
}
