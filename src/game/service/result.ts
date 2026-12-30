import type { Portion } from "../kitchen/food";
import type { Kitchen } from "../kitchen/kitchen";
import type { Cashbook } from "../trade/cashbook";
import type { Day } from "./day";
import type { Guests, Leaving } from "./guests";

/** How today went, so far. */
export type DayResult = Readonly<{
  served: number;
  /** Guests who left without eating, by reason. Reasons nobody had are left out. */
  lost: Partial<Record<Exclude<Leaving, "paid">, number>>;
  soldCents: number;
  cafeCents: number;
  /** What the food cooked and served today had cost. */
  foodCents: number;
  /** Paid for orders today, whenever they arrive. */
  orderedCents: number;
  /** Paid today for tea for the line. */
  teaCents: number;
  binnedGrams: number;
}>;

/** What some food had cost, to the cent. */
export const costOf = (portions: readonly Portion[]): number =>
  Math.round(portions.reduce((sum, { lot, grams }) => sum + (lot.costCents * grams) / lot.grams, 0));

export function makeResult(guests: Guests, cashbook: Cashbook, kitchen: Kitchen, day: Day): DayResult {
  const today = cashbook.entries.filter(({ at }) => at >= day.startedAt);
  const total = (wanted: string) =>
    today.reduce((sum, { reason, cents }) => (reason === wanted ? sum + cents : sum), 0);
  const lost: Partial<Record<Exclude<Leaving, "paid">, number>> = {};
  for (const { left } of guests.list) {
    if (left && left !== "paid") lost[left] = (lost[left] ?? 0) + 1;
  }
  return {
    served: guests.list.filter(({ servedAt }) => servedAt !== null).length,
    lost,
    soldCents: total("sale"),
    cafeCents: total("cafe"),
    foodCents: costOf(kitchen.used.contents) - day.usedCentsBefore,
    // Turned round without making -0 of nothing.
    orderedCents: 0 - total("order"),
    teaCents: 0 - total("tea"),
    binnedGrams: kitchen.bin.grams - day.binnedGramsBefore,
  };
}
