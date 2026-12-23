"use client";

import {
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { FridgeView } from "../game/content/fridge";
import type { Carried } from "../game/core/stock";
import { ignoreHeldEnter } from "./keys";
import styles from "./FridgePanel.module.css";

const STEP_G = 50;
const FIRST_G = 200;

/** The amount first offered from a lot with `left` grams. */
export const startingGrams = (left: number) => Math.min(FIRST_G, left);

/**
 * The amount after one press of minus or plus. It stays between one step, or all
 * that is left if that is less, and all that is left.
 */
export const steppedGrams = (grams: number, by: -1 | 1, left: number) =>
  Math.min(left, Math.max(Math.min(STEP_G, left), grams + by * STEP_G));

/**
 * The open fridge as a modal sheet, shown as soon as it mounts. `onClose` runs
 * once when the player closes it, and never because it was unmounted. `onTake`
 * and `onPutBack` ask for stock to move: the new `fridge` and `carried` show
 * that it did. `shelf` is a shelf's label.
 */
export function FridgePanel({
  fridge,
  carried,
  onTake,
  onPutBack,
  onClose,
}: {
  fridge: FridgeView;
  carried: Carried | null;
  onTake: (shelf: string, lotId: string, grams: number) => void;
  onPutBack: (shelf: string) => void;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const headingId = useId();
  /** The one amount row that is open. A lot can have a row on each shelf. */
  const [picking, setPicking] = useState<{ row: string; grams: number } | null>(
    null,
  );
  /** Said once the hands are empty again. */
  const [putAway, setPutAway] = useState("");
  /** The `data-focus` of the button to focus once the stock has moved. */
  const focusNext = useRef<string | null>(null);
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

  // The button pressed has just gone. Move on before focus is left on the page.
  useLayoutEffect(() => {
    const wanted = focusNext.current;
    if (wanted === null) return;
    focusNext.current = null;
    const buttons =
      dialogRef.current!.querySelectorAll<HTMLElement>("[data-focus]");
    Array.from(buttons)
      .find((button) => button.dataset.focus === wanted)
      ?.focus();
  }, [fridge, carried]);

  const takeFrom = (shelf: string, lotId: string, grams: number) => {
    setPicking(null);
    focusNext.current = putKey(shelf);
    onTake(shelf, lotId, grams);
  };

  const putOn = (shelf: string, { lotId, label, grams }: Carried) => {
    setPicking(null);
    setPutAway(`Put ${grams} g of ${label} on ${shelf}`);
    focusNext.current = takeKey(rowKey(shelf, lotId));
    onPutBack(shelf);
  };

  return (
    <dialog
      ref={dialogRef}
      className={styles.panel}
      aria-labelledby={headingId}
      // Game keys listen on window and must not act behind the panel.
      onKeyDown={(event) => event.stopPropagation()}
      // The rows move after the first click of a double click. The second must not
      // take focus or select whatever text is there by then.
      onMouseDown={(event) => {
        if (event.detail > 1) event.preventDefault();
      }}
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
        {/* Stays in the dialog, so a screen reader hears each change. */}
        <p className={styles.hand} role="status">
          {carried ? `Carrying ${carried.label} · ${carried.grams} g` : putAway}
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
                {shelf.lots.map((lot) => {
                  const row = rowKey(shelf.label, lot.id);
                  const blocked = carried !== null && carried.lotId !== lot.id;
                  const grams =
                    !blocked && picking?.row === row
                      ? Math.min(picking.grams, lot.grams)
                      : null;
                  const step = (by: -1 | 1) =>
                    setPicking({
                      row,
                      grams: steppedGrams(grams!, by, lot.grams),
                    });
                  const what = `${lot.label}, ${lot.grams} g, from ${shelf.label}`;
                  return (
                    <li key={row} className={styles.lot}>
                      <span className={styles.name}>{lot.label}</span>
                      <span className={styles.amount}>{`${lot.grams} g`}</span>
                      {blocked ? (
                        <p className={styles.why}>
                          You are holding another lot. Put it back first.
                        </p>
                      ) : (
                        <button
                          type="button"
                          className={styles.action}
                          data-focus={takeKey(row)}
                          aria-expanded={grams !== null}
                          aria-label={
                            grams === null
                              ? `Take ${what}`
                              : `Cancel taking ${what}`
                          }
                          onClick={() =>
                            setPicking(
                              grams === null
                                ? { row, grams: startingGrams(lot.grams) }
                                : null,
                            )
                          }
                          onKeyDown={ignoreHeldEnter}
                        >
                          {grams === null ? "Take" : "Cancel"}
                        </button>
                      )}
                      {grams !== null && (
                        <div className={styles.picker}>
                          {/* Not `disabled` at a limit: focus would be lost. */}
                          <button
                            type="button"
                            className={styles.step}
                            aria-label={`${STEP_G} g less`}
                            aria-disabled={
                              steppedGrams(grams, -1, lot.grams) === grams
                            }
                            onClick={() => step(-1)}
                            onKeyDown={ignoreHeldEnter}
                          >
                            −
                          </button>
                          <output className={styles.quantity}>{`${grams} g`}</output>
                          <button
                            type="button"
                            className={styles.step}
                            aria-label={`${STEP_G} g more`}
                            aria-disabled={
                              steppedGrams(grams, 1, lot.grams) === grams
                            }
                            onClick={() => step(1)}
                            onKeyDown={ignoreHeldEnter}
                          >
                            +
                          </button>
                          <button
                            type="button"
                            className={styles.confirm}
                            // The second click of a double click is not a new order.
                            onClick={(event) => {
                              if (event.detail < 2)
                                takeFrom(shelf.label, lot.id, grams);
                            }}
                            onKeyDown={ignoreHeldEnter}
                          >
                            {`Take ${grams} g`}
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className={styles.empty}>Empty</p>
            )}
            {carried && (
              <button
                type="button"
                className={styles.put}
                data-focus={putKey(shelf.label)}
                aria-label={`Put back here, ${shelf.label}`}
                onClick={(event) => {
                  if (event.detail < 2) putOn(shelf.label, carried);
                }}
                onKeyDown={ignoreHeldEnter}
              >
                Put back here
              </button>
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

/** One row of one shelf, as the lot's id alone may be on two. */
const rowKey = (shelf: string, lotId: string) => JSON.stringify([shelf, lotId]);
const takeKey = (row: string) => `take ${row}`;
const putKey = (shelf: string) => `put ${shelf}`;
