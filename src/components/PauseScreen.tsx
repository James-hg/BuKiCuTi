"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { GameSnapshot } from "../game/core/snapshot";
import type { SaveProblem, Visit } from "../save/keeper";
import { dollars } from "./format";
import { ignoreHeldEnter } from "./keys";
import styles from "./PauseScreen.module.css";
import { isFreshPress } from "./Prompt";
import { dayAndTime } from "./StatusBar";

/** A fresh press of P or of Escape, either of which continues. */
export const isContinueKey = (event: KeyboardEvent): boolean =>
  event.key === "Escape" ? !event.repeat : isFreshPress(event, "p");

/** What is said of trouble with the save. */
const TROUBLE: Readonly<Record<NonNullable<SaveProblem>, string>> = {
  unreadable: "Your saved game could not be read. It is set aside, and this is a new game.",
  unavailable: "The game cannot be saved here. It will be lost when you close this page.",
  openElsewhere: "This game is open in another tab. Close that tab, then try again.",
};

/**
 * Covers the game, and any open sheet, until the player continues. It is a
 * modal dialog of its own, so what lies below keeps its state and hears no key.
 * `onContinue` asks for that: it is up to the caller to take this away. A game
 * that is open in another tab cannot be continued here, only tried again.
 */
export function PauseScreen({
  game,
  visit,
  onContinue,
  onStartOver,
  onRetry,
}: Readonly<{
  game: GameSnapshot;
  /** How the player comes back, and what is wrong with the save. */
  visit: Visit;
  onContinue: () => void;
  /** Forgets the save and begins a new game. */
  onStartOver: () => void;
  /** Opens the save again, as when another tab had it. */
  onRetry: () => void;
}>) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  /** The button that has focus as each view of the card appears. */
  const mainRef = useRef<HTMLButtonElement>(null);
  /** The key that will act once let go. */
  const pressed = useRef("");
  const headingId = useId();
  const factsId = useId();
  /** Whether "Start over" was pressed, and is now asked about once more. */
  const [asking, setAsking] = useState(false);
  const elsewhere = visit.problem === "openElsewhere";
  /** What P and Escape do: keep the game, and in another tab nothing at all. */
  const goBack = elsewhere ? null : asking ? () => setAsking(false) : onContinue;

  useEffect(() => {
    const dialog = dialogRef.current!;
    const before = document.activeElement as HTMLElement | null;
    dialog.showModal();
    return () => {
      dialog.close();
      // By now the dialog may be out of the page, and focus gone with it.
      before?.focus({ preventScroll: true });
    };
  }, []);

  // After the effect above, which has opened the dialog by then.
  useEffect(() => mainRef.current!.focus(), [asking, elsewhere]);

  return (
    <dialog
      ref={dialogRef}
      className={styles.screen}
      aria-labelledby={headingId}
      aria-describedby={factsId}
      // Game keys listen on window and must not act behind the screen.
      onKeyDown={(event) => {
        event.stopPropagation();
        // Left to the browser, Escape may close the sheet below as well.
        if (event.key === "Escape") event.preventDefault();
        if (isContinueKey(event.nativeEvent)) pressed.current = event.key.toLowerCase();
      }}
      // On release: a key still held would repeat into the sheet, and Escape close it.
      onKeyUp={(event) => {
        if (event.key.toLowerCase() !== pressed.current) return;
        pressed.current = "";
        goBack?.();
      }}
      // A click beside the buttons leaves focus on one, or puts it back after the
      // player has been in the address bar, so that P still continues.
      onMouseDown={(event) => {
        if ((event.target as Element).closest("button")) return;
        event.preventDefault();
        mainRef.current!.focus();
      }}
      // Shut by the browser itself: the game must not stay held with no way on.
      // With the game in another tab there is none, so the card comes back.
      onClose={(event) => {
        if (event.currentTarget.open) return;
        if (!elsewhere) return onContinue();
        event.currentTarget.showModal();
        mainRef.current!.focus();
      }}
    >
      <h2 id={headingId} className={styles.title}>
        {elsewhere ? "Open elsewhere" : asking ? "Start over?" : "Paused"}
      </h2>
      <div id={factsId} className={styles.facts}>
        {asking ? (
          <p>This game will be gone for good, and a new one begins.</p>
        ) : (
          <>
            {visit.problem && (
              // It can turn up while the card is shown, when a save fails.
              <p className={styles.trouble} role={visit.problem === "unavailable" ? "alert" : undefined}>
                {TROUBLE[visit.problem]}
              </p>
            )}
            {/* Another tab plays on, so what is known of it here is out of date. */}
            {!elsewhere && (
              <>
                <p>{dayAndTime(game)}</p>
                <p>{dollars(game.cashCents)}</p>
              </>
            )}
          </>
        )}
      </div>
      {elsewhere ? (
        <button
          key="retry"
          ref={mainRef}
          type="button"
          className={styles.main}
          onClick={onRetry}
          onKeyDown={ignoreHeldEnter}
        >
          Try again
        </button>
      ) : asking ? (
        <>
          <button
            key="keep"
            ref={mainRef}
            type="button"
            className={styles.main}
            aria-describedby={factsId}
            onClick={() => setAsking(false)}
            onKeyDown={ignoreHeldEnter}
          >
            Keep my game
          </button>
          <button
            key="erase"
            type="button"
            className={styles.erase}
            // Not the second click of a double click on the button before.
            onClick={(event) => event.detail < 2 && onStartOver()}
            onKeyDown={ignoreHeldEnter}
          >
            Start over
          </button>
        </>
      ) : (
        <>
          <button
            key="continue"
            ref={mainRef}
            type="button"
            className={styles.main}
            aria-keyshortcuts="P Escape"
            onClick={onContinue}
            onKeyDown={ignoreHeldEnter}
          >
            <span>Continue</span>
            <kbd className={styles.key} aria-hidden="true">
              P
            </kbd>
          </button>
          <button
            key="ask"
            type="button"
            className={styles.startOver}
            onClick={() => setAsking(true)}
            onKeyDown={ignoreHeldEnter}
          >
            Start over
          </button>
        </>
      )}
    </dialog>
  );
}
