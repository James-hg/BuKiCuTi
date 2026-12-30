"use client";

import { useEffect, useState } from "react";
import type { FoodId } from "../game/content/foods";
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

/** Short enough for one line. */
const SHORT_NAMES: Readonly<Record<FoodId, string>> = {
  mushrooms: "mushrooms",
  napaCabbage: "cabbage",
  beef: "beef",
  onions: "onions",
  beefBones: "bones",
};

/** What is said of the foods that are low, or "" of none. */
export function lowLine(low: readonly FoodId[]): string {
  if (!low.length) return "";
  const [first, ...others] = low.map((id) => SHORT_NAMES[id]);
  return others.length > 1
    ? `Low: ${first} and ${others.length} more`
    : `Low: ${[first, ...others].join(", ")}`;
}

const lowFoods = ({ stock }: GameSnapshot): readonly FoodId[] =>
  stock.foods.filter(({ low }) => low).map(({ foodId }) => foodId);

/**
 * What a screen reader has to hear, as the low foods go from `known` to `low`:
 * those that have just fallen low. It stays until one of them is no longer low.
 */
export function lowNews(said: readonly FoodId[], known: readonly FoodId[], low: readonly FoodId[]): readonly FoodId[] {
  const fresh = low.filter((id) => !known.includes(id));
  if (fresh.length) return fresh;
  return said.every((id) => low.includes(id)) ? said : [];
}

/** Says each food as it falls low. It starts silent, and is not there before the lesson. */
function LowNews({ game }: { game: GameSnapshot }) {
  const low = lowFoods(game);
  const [heard, setHeard] = useState<{ known: readonly FoodId[]; said: readonly FoodId[] }>({ known: low, said: [] });
  if (low.join() !== heard.known.join()) {
    setHeard({ known: low, said: lowNews(heard.said, heard.known, low) });
  }
  if (!game.stock.taughtBy) return null;
  return (
    <p className={styles.unseen} role="status">
      {lowLine(heard.said)}
    </p>
  );
}

/** A fresh press of P, which pauses unless a panel is open. */
export const isPauseKey = (event: KeyboardEvent, game: GameSnapshot): boolean =>
  !game.panel && isFreshPress(event, "p");

/**
 * The day, the time, the cash and any delivery waiting, with the Pause button
 * beside them if there is an `onPause` to call. Clicks pass through the bar to the game, but not through the
 * button. Only the delivery line and the news of low stock are live regions: a
 * screen reader must not be told each time the clock moves.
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
        {/* Seen here and heard from the line below, which is only said of news. */}
        {lowFoods(game).length > 0 && (
          <p className={styles.low} aria-hidden="true">
            {lowLine(lowFoods(game))}
          </p>
        )}
        <LowNews game={game} />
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
    <>
      <p className={styles.unseen} role="status">
        {heard.said}
      </p>
      <LowNews game={game} />
    </>
  );
}
