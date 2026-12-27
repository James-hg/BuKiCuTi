"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { foods } from "../game/content/foods";
import type { Command } from "../game/core/commands";
import type { GameSnapshot, StorageView } from "../game/core/snapshot";
import { carrying } from "./CarriedItem";
import { weight } from "./format";
import { ignoreHeldEnter } from "./keys";
import type { Dispatch, PanelProps } from "./panels";
import styles from "./StorageList.module.css";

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

type Move = Extract<Command, { type: "take" | "put" }>;

/**
 * Asks the game to move food, and says what the list does next: the button to
 * focus, and what to announce once the hands are empty. Null when the game
 * refuses, and then nothing on the sheet is to change. `game` is the snapshot
 * from before the move.
 */
export function moveFood(
  game: GameSnapshot,
  dispatch: Dispatch,
  command: Move,
): Readonly<{ focus: string; said: string }> | null {
  if (!dispatch(command).ok) return null;
  if (command.type === "take") return { focus: putKey(command.from), said: "" };
  // Accepted, so there was food in hand, and it went to a shelf or the crate.
  const { lot, grams } = game.hands!;
  const { id, name } = [...game.fridge.shelves, game.crate].find(
    (storage) => storage.id === command.to,
  )!;
  return {
    focus: takeKey(rowKey(id, lot.id)),
    said: `Put ${weight(grams)} of ${foods[lot.foodId].name} ${id === game.crate.id ? "in" : "on"} ${name}`,
  };
}

/**
 * What one sheet remembers about its lists: the one amount row that is open, and
 * what was last put away.
 */
export function useListMemory() {
  const [picking, setPicking] = useState<{ row: string; grams: number } | null>(
    null,
  );
  const [putAway, setPutAway] = useState("");
  return { picking, setPicking, putAway, setPutAway };
}

/**
 * One place that holds food: its lots, and what can be taken from it or put in
 * it. A shelf or lot is named to the game by its id. A sheet with more than one
 * list gives them all the same `memory`, and says what is in hand itself. A list
 * without one says it to screen readers.
 */
export function StorageList({
  game,
  dispatch,
  storage,
  memory,
}: PanelProps &
  Readonly<{ storage: StorageView; memory?: ReturnType<typeof useListMemory> }>) {
  const { hands } = game;
  const own = useListMemory();
  const { picking, setPicking, putAway, setPutAway } = memory ?? own;
  const listRef = useRef<HTMLElement>(null);
  /** The `data-focus` of the button to focus once the food has moved. */
  const focusNext = useRef<string | null>(null);

  // The button pressed has just gone. Move on before focus is left on the page.
  useLayoutEffect(() => {
    const wanted = focusNext.current;
    if (wanted === null) return;
    focusNext.current = null;
    const buttons = listRef.current!.querySelectorAll<HTMLElement>("[data-focus]");
    Array.from(buttons)
      .find((button) => button.dataset.focus === wanted)
      ?.focus();
  }, [game]);

  const move = (command: Move) => {
    const next = moveFood(game, dispatch, command);
    if (!next) return;
    setPicking(null);
    setPutAway(next.said);
    focusNext.current = next.focus;
  };

  return (
    <section ref={listRef}>
      <h3 className={styles.heading}>{storage.name}</h3>
      {storage.contents.length ? (
        <ul className={styles.lots}>
          {storage.contents.map(({ lot, grams: left }) => {
            const row = rowKey(storage.id, lot.id);
            const name = foods[lot.foodId].name;
            const blocked = hands !== null && hands.lot.id !== lot.id;
            const grams =
              !blocked && picking?.row === row
                ? Math.min(picking.grams, left)
                : null;
            const step = (by: -1 | 1) =>
              setPicking({ row, grams: steppedGrams(grams!, by, left) });
            const what = `${name}, ${weight(left)}, from ${storage.name}`;
            return (
              <li key={row} className={styles.lot}>
                <span className={styles.name}>{name}</span>
                <span className={styles.amount}>{weight(left)}</span>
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
                      grams === null ? `Take ${what}` : `Cancel taking ${what}`
                    }
                    onClick={() =>
                      setPicking(
                        grams === null
                          ? { row, grams: startingGrams(left) }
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
                      aria-label={`${weight(STEP_G)} less`}
                      aria-disabled={steppedGrams(grams, -1, left) === grams}
                      onClick={() => step(-1)}
                      onKeyDown={ignoreHeldEnter}
                    >
                      −
                    </button>
                    <output className={styles.quantity}>{weight(grams)}</output>
                    <button
                      type="button"
                      className={styles.step}
                      aria-label={`${weight(STEP_G)} more`}
                      aria-disabled={steppedGrams(grams, 1, left) === grams}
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
                          move({ type: "take", from: storage.id, lotId: lot.id, grams });
                      }}
                      onKeyDown={ignoreHeldEnter}
                    >
                      {`Take ${weight(grams)}`}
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
      {hands && (
        <button
          type="button"
          className={styles.put}
          data-focus={putKey(storage.id)}
          aria-label={`Put back here, ${storage.name}`}
          onClick={(event) => {
            if (event.detail < 2) move({ type: "put", to: storage.id });
          }}
          onKeyDown={ignoreHeldEnter}
        >
          Put back here
        </button>
      )}
      {!memory && (
        <p className={styles.unseen} role="status">
          {hands ? carrying(hands) : putAway}
        </p>
      )}
    </section>
  );
}

/** One row of one place, as the lot's id alone may be in two. */
const rowKey = (storageId: string, lotId: string) => JSON.stringify([storageId, lotId]);
const takeKey = (row: string) => `take ${row}`;
const putKey = (storageId: string) => `put ${storageId}`;
