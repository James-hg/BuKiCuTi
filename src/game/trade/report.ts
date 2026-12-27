import type { Portion } from "../kitchen/food";
import type { Kitchen } from "../kitchen/kitchen";
import type { Cashbook } from "./cashbook";
import type { OrderBook } from "./orderBook";

/** Where every gram and cent went. */
export type Report = Readonly<{
  receivedGrams: number;
  storedGrams: number;
  carriedGrams: number;
  binnedGrams: number;
  openingCents: number;
  spentCents: number;
  cashCents: number;
}>;

const total = (values: number[]) => values.reduce((sum, value) => sum + value, 0);

export function makeReport(
  { orders }: OrderBook,
  cashbook: Cashbook,
  kitchen: Kitchen,
  hands: Portion | null,
): Report {
  const received = orders.filter(({ receivedAt }) => receivedAt !== null);
  const stored = [...kitchen.fridge.shelves, kitchen.crate];
  const [opening, ...rest] = cashbook.entries;
  return {
    receivedGrams: total(received.flatMap(({ lines }) => lines.map(({ grams }) => grams))),
    storedGrams: total(stored.map(({ grams }) => grams)),
    carriedGrams: hands?.grams ?? 0,
    binnedGrams: kitchen.bin.grams,
    openingCents: opening.cents,
    spentCents: total(rest.map(({ cents }) => -cents)),
    cashCents: cashbook.balanceCents,
  };
}
