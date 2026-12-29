"use client";

import { useId, useLayoutEffect, useRef } from "react";
import { foods } from "../game/content/foods";
import { suppliers } from "../game/content/suppliers";
import type { GameSnapshot } from "../game/core/snapshot";
import { orderState } from "../game/trade/orderBook";
import { cannotTake, carrying } from "./CarriedItem";
import { dollars, duration, weight, when } from "./format";
import { ignoreHeldEnter } from "./keys";
import type { Dispatch, PanelProps } from "./panels";
import { Sheet } from "./Sheet";
import { StorageList, useListMemory } from "./StorageList";
import styles from "./CratePanel.module.css";

/** A button: the one at `index` among those `selector` finds. */
type Target = Readonly<{ selector: string; index: number }>;

/**
 * Asks the game to check an order in, and says where focus goes next: the first
 * new lot's Take button. With a lot in hand no new one has such a button, so it
 * goes to Put back here. With trays or a hot pot there is neither, so it goes to
 * the next order's Check in. Null when the game refuses. `game` is the snapshot
 * from before.
 */
export function checkIn(
  game: GameSnapshot,
  dispatch: Dispatch,
  orderId: string,
): Target | null {
  if (!dispatch({ type: "receiveOrder", orderId }).ok) return null;
  if (game.trays.length || game.dish) return { selector: '[aria-label^="Check in"]', index: 0 };
  return game.hands
    ? { selector: '[data-focus^="put "]', index: 0 }
    : // New lots join the end of the crate, after those that have a button already.
      { selector: '[data-focus^="take "]', index: game.crate.contents.length };
}

/** The open delivery corner: the orders at the door, and what is unpacked. */
export function CratePanel({ game, dispatch }: PanelProps) {
  const { trays, orders, now, crate } = game;
  const why = cannotTake(game, { trays: false, lots: crate.contents.length > 0 });
  const memory = useListMemory();
  const id = useId();
  const bodyRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const focusNext = useRef<Target | null>(null);

  // The button pressed has just gone. Move on before focus is left on the page.
  useLayoutEffect(() => {
    const next = focusNext.current;
    if (!next) return;
    focusNext.current = null;
    const body = bodyRef.current!;
    const found = body.querySelectorAll<HTMLElement>(next.selector)[next.index];
    // With nothing left to go to, Close: the sheet's own, and the last in it.
    (found ?? [...body.closest("dialog")!.querySelectorAll("button")].at(-1))?.focus();
  }, [game]);

  // Longest waiting first, so one that arrives while the sheet is open goes last.
  const waiting = orders
    .filter((order) => orderState(order, now) === "atDoor")
    .sort((a, b) => a.arrivesAt - b.arrivesAt);
  const coming = orders
    .filter((order) => orderState(order, now) === "onTheWay")
    .map(({ arrivesAt }) => arrivesAt);
  const note = waiting.length
    ? null
    : coming.length
      ? `Next delivery ${when(now, Math.min(...coming))}.`
      : crate.contents.length
        ? null
        : "Nothing here. Order food at the desk.";

  // A delivery is added above the crate's list. It must not push the row in use
  // out of sight, as it can on a phone.
  const shownCount = useRef(waiting.length);
  useLayoutEffect(() => {
    const more = waiting.length > shownCount.current;
    shownCount.current = waiting.length;
    const used = document.activeElement;
    if (more && used && listRef.current!.contains(used)) {
      (used.closest("li") ?? used).scrollIntoView({ block: "nearest" });
    }
  }, [waiting.length]);

  return (
    <Sheet
      title="Deliveries"
      closeLabel="Close"
      onClose={() => dispatch({ type: "closePanel" })}
      header={
        <>
          {/* Stays in the dialog, so a screen reader hears each change. */}
          <p className={styles.hand} role="status">
            {carrying(game) ?? memory.putAway}
          </p>
          {trays.length > 0 && (
            <p className={styles.why}>Trays cannot go in the crate. It is for deliveries.</p>
          )}
          {why && <p className={styles.why}>{why}</p>}
        </>
      }
    >
      <div ref={bodyRef}>
        {waiting.length > 0 && (
          <section>
            <h3 className={styles.heading}>At the door</h3>
            <ul className={styles.orders}>
              {waiting.map((order) => {
                const { name } = suppliers.find(({ id }) => id === order.supplierId)!;
                const total = dollars(order.totalCents);
                const waited = now - order.arrivesAt;
                const cameId = `${id}${order.id}`;
                return (
                  <li key={order.id} className={styles.order}>
                    <p className={styles.from}>
                      <span className={styles.name}>{name}</span>
                      <span>{total}</span>
                    </p>
                    <p id={cameId} className={styles.came}>
                      {`Came ${when(now, order.arrivesAt)}${waited ? `, waiting ${duration(waited)}` : ""}`}
                    </p>
                    <ul className={styles.lines}>
                      {order.lines.map(({ offerId, foodId, grams }) => (
                        <li key={offerId}>{`${foods[foodId].name}, ${weight(grams)}`}</li>
                      ))}
                    </ul>
                    <button
                      type="button"
                      className={styles.check}
                      aria-label={`Check in, ${name}, ${total}`}
                      aria-describedby={cameId}
                      // The second click of a double click is not meant for this.
                      onClick={(event) => {
                        if (event.detail < 2)
                          focusNext.current = checkIn(game, dispatch, order.id);
                      }}
                      onKeyDown={ignoreHeldEnter}
                    >
                      Check in
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
        {note && <p className={styles.note}>{note}</p>}
        <div ref={listRef}>
          <StorageList game={game} dispatch={dispatch} storage={crate} memory={memory} />
        </div>
      </div>
    </Sheet>
  );
}
