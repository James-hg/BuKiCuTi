"use client";

import { useCallback, useEffect, useState } from "react";
import { menu } from "../game/content/menu";
import type { GameSnapshot, StoveView } from "../game/core/snapshot";
import type { Leaving } from "../game/service/guests";
import { yuan } from "./format";
import { REFUSALS, SPOIL_WARNING, spoilsIn } from "./ShopNews.words";
import styles from "./ShopNews.module.css";

/** How long a piece of news stays up, in real milliseconds. */
const SHOWN_MS = 4000;

type Pot = StoveView["pots"][number];

const soonSpoiled = (pot: Pot | undefined, now: number) =>
  pot?.state === "ready" && spoilsIn(pot, now) <= SPOIL_WARNING;

/**
 * What just happened between two snapshots, or null. Of two things at once, the
 * one that costs money is said.
 */
export function shopNews(before: GameSnapshot, after: GameSnapshot): string | null {
  const lost = (why: Exclude<Leaving, "paid">) =>
    (after.result.lost[why] ?? 0) > (before.result.lost[why] ?? 0);
  if (lost("waitedTooLong")) return "A guest gave up waiting for their food.";
  if (lost("notAsked")) return "A guest left before you took their order.";
  if (lost("lineFull")) return "A guest left, as the line at the door was full.";

  const earlier = (pot: Pot) => before.stove.pots.find(({ id }) => id === pot.id);
  const pot = (test: (pot: Pot) => boolean) => after.stove.pots.find(test);
  if (after.dish?.overdone && !before.dish) {
    return "That pot was left too long. It is spoiled: put it in the bin.";
  }
  const spoiled = pot((each) => each.state === "overdone" && earlier(each)?.state !== "overdone");
  if (spoiled) return `The ${menu[spoiled.potId].name} is spoiled on the stove.`;
  const spoiling = pot(
    (each) => soonSpoiled(each, after.now) && !soonSpoiled(earlier(each), before.now),
  );
  if (spoiling) return `The ${menu[spoiling.potId].name} is about to spoil.`;

  const { phase } = after.shop;
  if (before.shop.phase === "open" && (phase === "closing" || phase === "closed")) {
    return "The door is closed.";
  }
  const cupped = new Set(before.guests.filter(({ cup }) => cup).map(({ id }) => id));
  const poured = after.guests.filter(({ id, cup }) => cup && !cupped.has(id)).length;
  if (poured) return `Poured ${poured} ${poured === 1 ? "cup" : "cups"} of tea.`;
  const known = new Set(before.guests.map(({ id }) => id));
  if (after.guests.some(({ id, state }) => state === "atDoor" && !known.has(id))) {
    return "A guest is at the door.";
  }
  const ready = pot((each) => each.state === "ready" && earlier(each)?.state === "heating");
  if (ready) return `The ${menu[ready.potId].name} is ready.`;
  if (before.dishes.clean && !after.dishes.clean) return REFUSALS.noCleanDishes;
  const ate = new Set(before.guests.filter(({ state }) => state === "eating").map(({ id }) => id));
  if (after.guests.some(({ id, state }) => state === "done" && ate.has(id))) {
    return "A guest has finished and wants to pay.";
  }
  const paid = after.result.soldCents - before.result.soldCents;
  return paid > 0 ? `Paid: +${yuan(paid)}.` : null;
}

/** The news now up, and how many there have been, so that the same words show anew. */
export type News = Readonly<{ said: string | null; count: number }>;

/**
 * The news of the game as its snapshots come, each up for a moment. `say` puts
 * other words up, such as why something was refused.
 */
export function useShopNews(game: GameSnapshot | null): { news: News; say: (words: string) => void } {
  const [heard, setHeard] = useState({ game, said: null as string | null, count: 0 });
  if (game !== heard.game) {
    const said = game && heard.game ? shopNews(heard.game, game) : null;
    setHeard({
      game,
      // Gone with the game it was about.
      said: said ?? (game ? heard.said : null),
      count: heard.count + (said ? 1 : 0),
    });
  }

  useEffect(() => {
    const timer = setTimeout(() => setHeard((now) => ({ ...now, said: null })), SHOWN_MS);
    return () => clearTimeout(timer);
  }, [heard.count]);

  const say = useCallback(
    (said: string) => setHeard((now) => ({ ...now, said, count: now.count + 1 })),
    [],
  );
  return { news: heard, say };
}

/**
 * Shows the news. It is always in the page, so that a screen reader hears it
 * fill. On a sheet it lies over the title, where there is nothing to press.
 */
export function ShopNews({ news, onSheet = false }: Readonly<{ news: News; onSheet?: boolean }>) {
  return (
    <div role="status" className={onSheet ? styles.onSheet : styles.corner}>
      {news.said && (
        <p key={news.count} className={styles.news}>
          {news.said}
        </p>
      )}
    </div>
  );
}
