import type { FoodId } from "../content/foods";
import type { Supplier } from "../content/suppliers";

/** Packs wanted, by offer id. */
export type Basket = Readonly<Record<string, number>>;
/** `grams` and `costCents` are for all the packs together. */
export type OrderLine = Readonly<{
  offerId: string;
  foodId: FoodId;
  packs: number;
  grams: number;
  costCents: number;
}>;
export type Quote = Readonly<{ lines: readonly OrderLine[]; totalCents: number }>;

const MOST_PACKS = 99;

/** Lines in the supplier's own order, without zeros. Null if the basket is invalid. */
export function quote(supplier: Supplier, basket: Basket): Quote | null {
  const valid = Object.entries(basket).every(
    ([id, packs]) =>
      supplier.offers.some((offer) => offer.id === id) &&
      Number.isInteger(packs) && packs >= 0 && packs <= MOST_PACKS,
  );
  if (!valid) return null;
  const lines = supplier.offers.flatMap(({ id, foodId, grams, priceCents }): OrderLine[] => {
    const packs = basket[id] ?? 0;
    if (packs === 0) return [];
    return [{ offerId: id, foodId, packs, grams: packs * grams, costCents: packs * priceCents }];
  });
  return { lines, totalCents: lines.reduce((sum, line) => sum + line.costCents, 0) };
}
