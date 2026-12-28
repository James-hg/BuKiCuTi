"use client";

import { useState } from "react";
import type { GameSnapshot } from "../game/core/snapshot";
import { orderState } from "../game/trade/orderBook";
import { dollars, timeOfDay } from "./format";
import styles from "./StatusBar.module.css";

/** The shown time moves in steps of this many minutes, so it is calm to look at. */
const STEP_MIN = 5;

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

/**
 * The day, the time, the cash and any delivery waiting. Clicks pass through to
 * the game. Only the delivery line is a live region: a screen reader must not be
 * told each time the clock moves.
 */
export function StatusBar({ game }: { game: GameSnapshot }) {
  const { day, minuteOfDay, cashCents } = game;
  return (
    <div className={styles.bar}>
      <p>{`Day ${day} · ${timeOfDay(minuteOfDay - (minuteOfDay % STEP_MIN))}`}</p>
      <p>{dollars(cashCents)}</p>
      {/* Always in the page, so that a screen reader hears it fill. */}
      <p className={styles.door} role="status">
        {doorNews(atDoor(game))}
      </p>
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
