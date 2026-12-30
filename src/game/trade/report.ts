import type { Kitchen } from "../kitchen/kitchen";
import { trayGrams } from "../kitchen/tray";
import type { Shopkeeper } from "../world/shopkeeper";
import type { Cashbook, CashEntry } from "./cashbook";
import type { OrderBook } from "./orderBook";

/** Where every gram and cent went. */
export type Report = Readonly<{
  receivedGrams: number;
  /** On shelves, in the crate and on the island, trays included. */
  storedGrams: number;
  /** In hand: loose, on trays or in a pot. */
  carriedGrams: number;
  /** In pots on the stove. */
  heatingGrams: number;
  /** Cooked into broth, or eaten. */
  usedGrams: number;
  binnedGrams: number;
  openingCents: number;
  spentCents: number;
  /** Spent on tea for the line, which is not food. */
  teaCents: number;
  earnedCents: number;
  cashCents: number;
}>;

const total = (values: number[]) => values.reduce((sum, value) => sum + value, 0);

export function makeReport(
  { orders }: OrderBook,
  cashbook: Cashbook,
  kitchen: Kitchen,
  { hands, trays, dish }: Pick<Shopkeeper, "hands" | "trays" | "dish">,
): Report {
  const received = orders.filter(({ receivedAt }) => receivedAt !== null);
  const cents = (counts: (entry: CashEntry) => boolean) =>
    total(cashbook.entries.filter(counts).map((entry) => entry.cents));
  return {
    receivedGrams: total(received.flatMap(({ lines }) => lines.map(({ grams }) => grams))),
    storedGrams: total(kitchen.stores.map(({ grams }) => grams)),
    carriedGrams:
      (hands?.grams ?? 0) + total(trays.map(trayGrams)) + (dish ? trayGrams(dish.tray) : 0),
    heatingGrams: total(kitchen.stove.pots.map(({ tray }) => trayGrams(tray))),
    usedGrams: kitchen.used.grams,
    binnedGrams: kitchen.bin.grams,
    openingCents: cents(({ reason }) => reason === "opening"),
    // Turned round without making -0 of nothing.
    spentCents: 0 - cents(({ reason }) => reason === "order"),
    teaCents: 0 - cents(({ reason }) => reason === "tea"),
    earnedCents: cents(({ reason }) => reason === "sale" || reason === "cafe"),
    cashCents: cashbook.balanceCents,
  };
}

/** Grams received that are nowhere to be found. Anything but 0 is a bug. */
export const foodBalance = (report: Report): number =>
  report.receivedGrams - report.storedGrams - report.carriedGrams -
  report.heatingGrams - report.usedGrams - report.binnedGrams;
