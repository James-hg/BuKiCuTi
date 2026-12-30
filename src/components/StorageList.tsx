"use client";

import {
  useEffectEvent,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { Command } from "../game/core/commands";
import type { GameSnapshot, StorageView } from "../game/core/snapshot";
import { conditionOf } from "../game/kitchen/food";
import { carrying } from "./CarriedItem";
import { weight } from "./format";
import { ignoreHeldEnter } from "./keys";
import { lotName, lotOrigin } from "./lotText";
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

/**
 * Why the food in hand cannot go into `storage`, or null if it can. The game
 * refuses such a put by itself: this is what the player is told beforehand.
 */
export function shortOfRoom(
  { grams, limitGrams }: StorageView,
  /** Loose food in hand, or a tray. */
  hands: Readonly<{ grams: number }>,
): string | null {
  if (limitGrams === null || grams + hands.grams <= limitGrams) return null;
  return `Needs ${weight(hands.grams)}, ${weight(limitGrams - grams)} free.`;
}

type Move = Extract<Command, { type: "take" | "put" }>;

/**
 * Asks the game to move food, and says what the list does next: the button to
 * focus, and what to announce once the hands are empty. Null when nothing moved,
 * and then nothing on the sheet is to change. A put there is no room for is not
 * even asked for. `game` is the snapshot from before the move.
 */
export function moveFood(
  game: GameSnapshot,
  dispatch: Dispatch,
  command: Move,
): Readonly<{ focus: string; said: string }> | null {
  if (command.type === "take") {
    return dispatch(command).ok ? { focus: putKey(command.from), said: "" } : null;
  }
  const to = [...game.fridge.shelves, game.crate, game.island].find(({ id }) => id === command.to);
  if (to && game.hands && shortOfRoom(to, game.hands)) return null;
  if (!dispatch(command).ok) return null;
  // Accepted, so there was food in hand, and it went to one of those places.
  const { lot, grams } = game.hands!;
  const { id, name } = to!;
  return {
    focus: takeKey(rowKey(id, lot.id)),
    said: `Put ${weight(grams)} of ${lotName(lot)} ${id === game.crate.id ? "in" : "on"} ${name}`,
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
 * One place that holds food: its trays, its lots, and what can be taken from it
 * or put in it. The sheet hands the trays' own list in as `children`. A shelf or
 * lot is named to the game by its id. A sheet with more than one list gives them
 * all the same `memory`, and says what is in hand itself. A list without one
 * says it to screen readers.
 */
export function StorageList({
  game,
  dispatch,
  storage,
  memory,
  children,
  afterPut,
}: PanelProps &
  Readonly<{
    storage: StorageView;
    memory?: ReturnType<typeof useListMemory>;
    children?: ReactNode;
    /** A better place for focus once food is put here than the lot's Take button. */
    afterPut?: () => HTMLElement | null;
  }>) {
  const { hands, trays, dish, tea } = game;
  /** Trays, a hot pot or tea fill the hands: no lot can be taken. The sheet says so. */
  const full = trays.length > 0 || dish !== null || tea.cups > 0;
  /** At work, as at the island, the game refuses every move. */
  const busy = game.work !== null;
  const own = useListMemory();
  const { picking, setPicking, putAway, setPutAway } = memory ?? own;
  const listRef = useRef<HTMLElement>(null);
  /** Sets this list's text ids apart from another's: a lot can be in two. */
  const id = useId();
  /** The `data-focus` of the button to focus once the food has moved. */
  const focusNext = useRef<string | null>(null);
  const wasPut = useRef(false);
  const whereAfterPut = useEffectEvent(() => afterPut?.() ?? null);

  // The button pressed has just gone. Move on before focus is left on the page.
  useLayoutEffect(() => {
    const wanted = focusNext.current;
    if (wanted === null) return;
    focusNext.current = null;
    const buttons = listRef.current!.querySelectorAll<HTMLElement>("[data-focus]");
    const elsewhere = wasPut.current ? whereAfterPut() : null;
    (elsewhere ?? Array.from(buttons).find((button) => button.dataset.focus === wanted))?.focus();
  }, [game]);

  const move = (command: Move) => {
    const next = moveFood(game, dispatch, command);
    if (!next) return;
    setPicking(null);
    setPutAway(next.said);
    focusNext.current = next.focus;
    wasPut.current = command.type === "put";
  };

  const short = hands && shortOfRoom(storage, hands);

  return (
    <section ref={listRef}>
      <h3 className={styles.heading}>{storage.name}</h3>
      {storage.limitGrams !== null ? (
        <p className={styles.holds}>
          {`${weight(storage.grams)} of ${weight(storage.limitGrams)}`}
        </p>
      ) : (
        storage.grams > 0 && <p className={styles.holds}>{weight(storage.grams)}</p>
      )}
      {/* Trays first, then the loose food. */}
      {children}
      {storage.contents.length ? (
        <ul className={styles.lots}>
          {storage.contents.map((portion) => {
            const { lot, grams: left } = portion;
            const row = rowKey(storage.id, lot.id);
            const name = lotName(lot);
            const condition = conditionOf(portion);
            const conditionId = `${id}${lot.id}-condition`;
            const originId = `${id}${lot.id}-origin`;
            const about = `${conditionId} ${originId}`;
            const blocked = hands !== null && hands.lot.id !== lot.id;
            const grams =
              !blocked && !full && picking?.row === row
                ? Math.min(picking.grams, left)
                : null;
            const step = (by: -1 | 1) =>
              setPicking({ row, grams: steppedGrams(grams!, by, left) });
            const what = `${name}, ${weight(left)}, from ${storage.name}`;
            const least = grams !== null && steppedGrams(grams, -1, left) === grams;
            const most = grams !== null && steppedGrams(grams, 1, left) === grams;
            const limit = most ? "All there is" : least ? "Smallest amount" : null;
            const limitId = `${id}${lot.id}-limit`;
            return (
              <li key={row} className={styles.lot}>
                <span className={styles.name}>
                  {name}
                  <span
                    id={conditionId}
                    className={styles.condition}
                    data-condition={condition}
                  >
                    {condition}
                  </span>
                </span>
                <span className={styles.amount}>{weight(left)}</span>
                <p id={originId} className={styles.origin}>
                  {lotOrigin(lot, game.now)}
                </p>
                {blocked ? (
                  <p className={styles.why}>
                    You are holding another lot. Put it back first.
                  </p>
                ) : full ? null : (
                  <div className={styles.actions}>
                    <button
                      type="button"
                      className={styles.action}
                      data-focus={takeKey(row)}
                      aria-expanded={grams !== null}
                      aria-disabled={busy}
                      aria-label={
                        grams === null ? `Take ${what}` : `Cancel taking ${what}`
                      }
                      aria-describedby={about}
                      // After a put this button can be under the pointer, and
                      // the second click of that double click is not meant for it.
                      onClick={(event) => {
                        if (event.detail < 2 && !busy)
                          setPicking(
                            grams === null
                              ? { row, grams: startingGrams(left) }
                              : null,
                          );
                      }}
                      onKeyDown={ignoreHeldEnter}
                    >
                      {grams === null ? "Take" : "Cancel"}
                    </button>
                    <button
                      type="button"
                      className={styles.action}
                      aria-label={`Take all of ${what}`}
                      aria-describedby={about}
                      aria-disabled={busy}
                      onClick={(event) => {
                        if (event.detail < 2)
                          move({ type: "take", from: storage.id, lotId: lot.id, grams: left });
                      }}
                      onKeyDown={ignoreHeldEnter}
                    >
                      Take all
                    </button>
                  </div>
                )}
                {grams !== null && (
                  <div className={styles.picker}>
                    {/* Not `disabled` at a limit: focus would be lost. */}
                    <button
                      type="button"
                      className={styles.step}
                      aria-label={`${weight(STEP_G)} less`}
                      aria-disabled={least}
                      aria-describedby={least ? limitId : undefined}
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
                      aria-disabled={most}
                      aria-describedby={most ? limitId : undefined}
                      onClick={() => step(1)}
                      onKeyDown={ignoreHeldEnter}
                    >
                      +
                    </button>
                    <button
                      type="button"
                      className={styles.confirm}
                      aria-disabled={busy}
                      // The second click of a double click is not a new order.
                      onClick={(event) => {
                        if (event.detail < 2)
                          move({ type: "take", from: storage.id, lotId: lot.id, grams });
                      }}
                      onKeyDown={ignoreHeldEnter}
                    >
                      {`Take ${weight(grams)}`}
                    </button>
                    {limit && (
                      <p id={limitId} className={styles.limit}>
                        {limit}
                      </p>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        storage.trays.length === 0 && <p className={styles.empty}>Empty</p>
      )}
      {hands && (
        <>
          <button
            type="button"
            className={styles.put}
            data-focus={putKey(storage.id)}
            aria-label={`Put back here, ${storage.name}`}
            // Not `disabled` when there is no room: it could not be reached to ask why.
            aria-disabled={busy || short !== null}
            aria-describedby={short ? `${id}short` : undefined}
            onClick={(event) => {
              if (event.detail < 2) move({ type: "put", to: storage.id });
            }}
            onKeyDown={ignoreHeldEnter}
          >
            Put back here
          </button>
          {short && (
            <p id={`${id}short`} className={styles.why}>
              {short}
            </p>
          )}
        </>
      )}
      {!memory && (
        <p className={styles.unseen} role="status">
          {carrying(game) ?? putAway}
        </p>
      )}
    </section>
  );
}

/** One row of one place, as the lot's id alone may be in two. */
const rowKey = (storageId: string, lotId: string) => JSON.stringify([storageId, lotId]);
const takeKey = (row: string) => `take ${row}`;
const putKey = (storageId: string) => `put ${storageId}`;
