"use client";

import { useEffect, useState } from "react";
import type { GameSnapshot } from "../game/core/snapshot";
import { orderState } from "../game/trade/orderBook";
import { dollars, timeOfDay } from "./format";
import { ignoreHeldEnter } from "./keys";
import { isFreshPress } from "./Prompt";
import styles from "./StatusBar.module.css";

/** The shown time moves in steps of this many minutes, so it is calm to look at. */
const STEP_MIN = 5;
/** How long money just earned stays beside the cash, in real milliseconds. */
const EARNED_MS = 3000;

/** The day and the time, as the bar and the pause screen say them. */
export const dayAndTime = ({ day, minuteOfDay }: GameSnapshot): string =>
  `Day ${day} · ${timeOfDay(minuteOfDay - (minuteOfDay % STEP_MIN))}`;

/** What is said of `count` deliveries waiting at the door, or "" of none. */
export const doorNews = (count: number): string =>
  count > 1
    ? `${count} deliveries at the door`
    : count === 1
      ? "Delivery at the door"
      : "";

/** What to say as the number at the door goes from `before` to `after`: only of arrivals. */
export const arrivalNews = (before: number, after: number): string =>
  after > before ? doorNews(after) : "";

const atDoor = ({ orders, now }: GameSnapshot) =>
  orders.filter((order) => orderState(order, now) === "atDoor").length;

/** A fresh press of P, which pauses unless a panel is open. */
export const isPauseKey = (event: KeyboardEvent, game: GameSnapshot): boolean =>
  !game.panel && isFreshPress(event, "p");

/**
 * The day, the time, the cash and any delivery waiting, with the Pause button
 * beside them if there is an `onPause` to call. Clicks pass through the bar to the game, but not through the
 * button. Only the delivery line is a live region: a screen reader must not be
 * told each time the clock moves.
 */
export function StatusBar({
  game,
  onPause,
}: Readonly<{ game: GameSnapshot; onPause?: () => void }>) {
  // Set in the same redraw as the cash, so the two never disagree.
  const [cash, setCash] = useState({ cents: game.cashCents, earned: 0 });
  if (cash.cents !== game.cashCents) {
    setCash({ cents: game.cashCents, earned: Math.max(0, game.cashCents - cash.cents) });
  }
  useEffect(() => {
    if (!cash.earned) return;
    const timer = setTimeout(() => setCash((now) => ({ ...now, earned: 0 })), EARNED_MS);
    return () => clearTimeout(timer);
  }, [cash]);

  useEffect(() => {
    if (!onPause) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isPauseKey(event, game)) return;
      event.preventDefault();
      onPause();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [game, onPause]);

  return (
    <div className={styles.top}>
      <div className={styles.bar}>
        <p>{dayAndTime(game)}</p>
        <p>
          {dollars(game.cashCents)}
          {cash.earned > 0 && <span className={styles.earned}>{` +${dollars(cash.earned)}`}</span>}
        </p>
        {/* Always in the page, so that a screen reader hears it fill. */}
        <p className={styles.door} role="status">
          {doorNews(atDoor(game))}
        </p>
      </div>
      {onPause && (
        <button
          type="button"
          className={styles.pause}
          aria-label="Pause"
          aria-keyshortcuts="P"
          onClick={onPause}
          onKeyDown={ignoreHeldEnter}
        >
          <span className={styles.bars} aria-hidden="true" />
          <kbd className={styles.key} aria-hidden="true">
            P
          </kbd>
        </button>
      )}
    </div>
  );
}

/**
 * Says each arrival to a screen reader from inside an open sheet, as the bar
 * behind a modal sheet is not heard. It starts silent.
 */
export function DoorNews({ game }: { game: GameSnapshot }) {
  const waiting = atDoor(game);
  const [heard, setHeard] = useState({ waiting, said: "" });
  if (waiting !== heard.waiting) {
    setHeard({ waiting, said: arrivalNews(heard.waiting, waiting) });
  }
  return (
    <p className={styles.unseen} role="status">
      {heard.said}
    </p>
  );
}
