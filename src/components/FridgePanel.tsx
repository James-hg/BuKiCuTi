"use client";

import { useEffect, useEffectEvent, useId, useRef } from "react";
import type { FridgeView } from "../game/content/fridge";
import { ignoreHeldEnter } from "./keys";
import styles from "./FridgePanel.module.css";

/**
 * The open fridge as a modal sheet, shown as soon as it mounts. `onClose` runs
 * once when the player closes it, and never because it was unmounted.
 */
export function FridgePanel({
  fridge,
  onClose,
}: {
  fridge: FridgeView;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const headingId = useId();
  // The latest `onClose`, without reopening the dialog when it changes.
  const closed = useEffectEvent(() => onClose());

  useEffect(() => {
    const dialog = dialogRef.current!;
    // Strict Mode closes and reopens the dialog while the first "close" is
    // still queued. Only a dialog that is really shut counts.
    const onShut = () => {
      if (!dialog.open) closed();
    };
    dialog.addEventListener("close", onShut);
    dialog.showModal();
    buttonRef.current!.focus();
    return () => {
      dialog.removeEventListener("close", onShut);
      dialog.close();
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className={styles.panel}
      aria-labelledby={headingId}
      // Game keys listen on window and must not act behind the panel.
      onKeyDown={(event) => event.stopPropagation()}
    >
      <header className={styles.header}>
        <h2 id={headingId} className={styles.title}>
          {fridge.name}
        </h2>
        <p className={styles.status}>
          <span>{`Actual ${fridge.actualC}°C`}</span>
          <span>{`Target ${fridge.targetC}°C`}</span>
          <span>Door open</span>
        </p>
      </header>
      {/* Focusable, so the arrow keys can scroll a long list. */}
      <div
        className={styles.shelves}
        role="region"
        aria-label="Shelves"
        tabIndex={0}
      >
        {fridge.shelves.map((shelf) => (
          <section key={shelf.label}>
            <h3 className={styles.shelf}>{shelf.label}</h3>
            {shelf.lots.length ? (
              <ul className={styles.lots}>
                {shelf.lots.map((lot) => (
                  <li key={lot.id} className={styles.lot}>
                    <span className={styles.name}>{lot.label}</span>
                    <span className={styles.amount}>{`${lot.grams} g`}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className={styles.empty}>Empty</p>
            )}
          </section>
        ))}
      </div>
      <footer className={styles.footer}>
        <button
          ref={buttonRef}
          type="button"
          className={styles.close}
          onClick={() => dialogRef.current?.close()}
          onKeyDown={ignoreHeldEnter}
        >
          Close door
        </button>
      </footer>
    </dialog>
  );
}
