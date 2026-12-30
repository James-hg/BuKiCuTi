"use client";

import { useId } from "react";
import {
  FIRST_OPENING,
  FULL_LUNCH_HOURS,
  LAST_CLOSING,
  LATEST_OPENING,
  practiceGuests,
  SECONDS_PER_MINUTE,
  SHORT_LUNCH_HOURS,
} from "../game/content/service";
import type { Command } from "../game/core/commands";
import type { GameSnapshot } from "../game/core/snapshot";
import { timeOfDay, when } from "./format";
import { ignoreHeldEnter } from "./keys";
import type { PanelProps } from "./panels";
import { Sheet } from "./Sheet";
import { useKeptFocus } from "./StovePanel.focus";
import styles from "./SignPanel.module.css";

/** Why the shop cannot open just now, or null. Asked only before it has opened. */
export function whyShut({ shop, stove, now, minuteOfDay }: GameSnapshot): string | null {
  if (!shop.mayOpen) {
    if (shop.practice) return "It is too late to open today.";
    return minuteOfDay < FIRST_OPENING
      ? `Too early. Lunch can start from ${timeOfDay(FIRST_OPENING)}.`
      : `Too late. Lunch had to start by ${timeOfDay(LATEST_OPENING)}.`;
  }
  if (stove.servings) return null;
  return stove.brothReadyAt === null
    ? "There is no broth. Cook a batch at the stove first."
    : `The broth is not ready until ${when(now, stove.brothReadyAt)}.`;
}

/**
 * The ways to open: what each is called, and when it would end. The practice day
 * has one, and the game takes it as long as a short lunch.
 */
export function openingChoices({ shop, now, minuteOfDay }: GameSnapshot) {
  const end = (hours: number) =>
    shop.practice ? now + hours * 60 : Math.min(now + hours * 60, now - minuteOfDay + LAST_CLOSING);
  const lunch = (hours: number, name: string) => {
    const realMinutes = Math.round(((end(hours) - now) * SECONDS_PER_MINUTE.open) / 60);
    return { hours, ends: end(hours), name: shop.mayOpen ? `${name}, about ${realMinutes} min` : name };
  };
  return shop.practice
    ? [
        {
          hours: SHORT_LUNCH_HOURS,
          ends: end(SHORT_LUNCH_HOURS),
          name: `Open for ${SHORT_LUNCH_HOURS} hours, ${practiceGuests.length} guests`,
        },
      ]
    : [lunch(FULL_LUNCH_HOURS, "Full lunch"), lunch(SHORT_LUNCH_HOURS, "Short lunch")];
}

/** The sign by the door: opening the shop, and closing it early. */
export function SignPanel({ game, dispatch }: PanelProps) {
  const kept = useKeptFocus();
  const reasonId = useId();
  const { shop, now } = game;
  const close = () => dispatch({ type: "closePanel" });
  const turn = (command: Command) => {
    if (dispatch(command).ok) close();
  };
  const why = shop.phase === "morning" ? whyShut(game) : null;

  return (
    <Sheet title="Door sign" closeLabel="Close" onClose={close}>
      <div ref={kept} className={styles.sign}>
        {shop.phase === "morning" && (
          <>
            {shop.practice && <p>Today is for practice. Open whenever you are ready.</p>}
            {openingChoices(game).map(({ hours, ends, name }) => (
              <button
                key={hours}
                type="button"
                className={styles.turn}
                // Not `disabled`: it keeps focus, and the reason is read with it.
                aria-disabled={why !== null}
                aria-describedby={why ? reasonId : undefined}
                // The second click of a double click is not meant for this.
                onClick={(event) => {
                  if (event.detail < 2 && !why) turn({ type: "openShop", hours });
                }}
                onKeyDown={ignoreHeldEnter}
              >
                <span className={styles.name}>{name}</span>
                {!why && <span>{`${when(now, now)} to ${when(now, ends)}`}</span>}
              </button>
            ))}
            {why && <p id={reasonId}>{why}</p>}
          </>
        )}
        {shop.phase === "open" && (
          <>
            <p>{`The shop is open until ${when(now, shop.closesAt!)}.`}</p>
            <button
              type="button"
              className={styles.turn}
              onClick={(event) => {
                if (event.detail < 2) turn({ type: "closeShop" });
              }}
              onKeyDown={ignoreHeldEnter}
            >
              <span className={styles.name}>Close early</span>
            </button>
            <p>Guests with a ticket are still served. Nobody else comes in.</p>
          </>
        )}
        {shop.phase === "closing" && <p>The door is closed. Guests with a ticket are still served.</p>}
        {shop.phase === "closed" && <p>The shop is closed for the day.</p>}
      </div>
    </Sheet>
  );
}
