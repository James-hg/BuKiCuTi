"use client";

import { useEffect, useId, useRef } from "react";
import type { GameSnapshot } from "../game/core/snapshot";
import type { Visit } from "../save/keeper";
import { dollars } from "./format";
import { ignoreHeldEnter } from "./keys";
import styles from "./PauseScreen.module.css";
import { isFreshPress } from "./Prompt";
import { dayAndTime } from "./StatusBar";

/** A fresh press of P or of Escape, either of which continues. */
export const isContinueKey = (event: KeyboardEvent): boolean =>
  event.key === "Escape" ? !event.repeat : isFreshPress(event, "p");

/**
 * Covers the game, and any open sheet, until the player continues. It is a
 * modal dialog of its own, so what lies below keeps its state and hears no key.
 * `onContinue` asks for that: it is up to the caller to take this away.
 */
export function PauseScreen({
  game,
  onContinue,
}: Readonly<{
  game: GameSnapshot;
  /** How the player comes back. S3-007 shows it, and the two below. */
  visit: Visit;
  onContinue: () => void;
  /** Forgets the save and begins a new game. */
  onStartOver: () => void;
  /** Opens the save again, as when another tab had it. */
  onRetry: () => void;
}>) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const continueRef = useRef<HTMLButtonElement>(null);
  /** The key that will continue once let go. */
  const pressed = useRef("");
  const headingId = useId();
  const factsId = useId();

  useEffect(() => {
    const dialog = dialogRef.current!;
    const before = document.activeElement as HTMLElement | null;
    dialog.showModal();
    continueRef.current!.focus();
    return () => {
      dialog.close();
      // By now the dialog may be out of the page, and focus gone with it.
      before?.focus({ preventScroll: true });
    };
  }, []);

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
        if (event.key.toLowerCase() === pressed.current) onContinue();
      }}
      // A click beside the button leaves focus on it, or puts it back after the
      // player has been in the address bar, so that P still continues.
      onMouseDown={(event) => {
        if ((event.target as Element).closest("button")) return;
        event.preventDefault();
        continueRef.current!.focus();
      }}
      // Shut by the browser itself: the game must not stay held with no way on.
      onClose={(event) => {
        if (!event.currentTarget.open) onContinue();
      }}
    >
      <h2 id={headingId} className={styles.title}>
        Paused
      </h2>
      <div id={factsId} className={styles.facts}>
        <p>{dayAndTime(game)}</p>
        <p>{dollars(game.cashCents)}</p>
      </div>
      <button
        ref={continueRef}
        type="button"
        className={styles.continue}
        aria-keyshortcuts="P Escape"
        onClick={onContinue}
        onKeyDown={ignoreHeldEnter}
      >
        <span>Continue</span>
        <kbd className={styles.key} aria-hidden="true">
          P
        </kbd>
      </button>
    </dialog>
  );
}
