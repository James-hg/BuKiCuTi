import type { FridgeView, ShelfLot } from "../content/fridge";

/** What the shopkeeper has in hand: some or all of one lot. */
export type Carried = Readonly<{ lotId: string; label: string; grams: number }>;
export type Stock = Readonly<{ fridge: FridgeView; carried: Carried | null }>;

/**
 * Moves whole `grams` of a lot on the shelf labelled `shelf` into the hand,
 * which holds one lot at a time. Null when refused. The input is never changed.
 */
export function take(
  stock: Stock,
  shelf: string,
  lotId: string,
  grams: number,
): Stock | null {
  const { fridge, carried } = stock;
  const lot = fridge.shelves
    .find(({ label }) => label === shelf)
    ?.lots.find(({ id }) => id === lotId);
  if (!lot || (carried && carried.lotId !== lotId)) return null;
  if (!Number.isInteger(grams) || grams <= 0 || grams > lot.grams) return null;
  const left = lot.grams - grams;
  return {
    fridge: withLots(fridge, shelf, (lots) =>
      lots.flatMap((other) => {
        if (other !== lot) return [other];
        return left ? [{ ...lot, grams: left }] : [];
      }),
    ),
    carried: { lotId, label: lot.label, grams: (carried?.grams ?? 0) + grams },
  };
}

/**
 * Puts everything in hand on the shelf labelled `shelf`, joining the lot's row
 * if it has one there. Null when refused. The input is never changed.
 */
export function putBack(stock: Stock, shelf: string): Stock | null {
  const { fridge, carried } = stock;
  const place = fridge.shelves.find(({ label }) => label === shelf);
  if (!place || !carried) return null;
  const { lotId, label, grams } = carried;
  const joins = place.lots.some(({ id }) => id === lotId);
  return {
    fridge: withLots(fridge, shelf, (lots) =>
      joins
        ? lots.map((lot) =>
            lot.id === lotId ? { ...lot, grams: lot.grams + grams } : lot,
          )
        : [...lots, { id: lotId, label, grams }],
    ),
    carried: null,
  };
}

/** A copy of `fridge` with the lots on one shelf replaced. */
const withLots = (
  fridge: FridgeView,
  shelf: string,
  change: (lots: readonly ShelfLot[]) => readonly ShelfLot[],
): FridgeView => ({
  ...fridge,
  shelves: fridge.shelves.map((other) =>
    other.label === shelf ? { ...other, lots: change(other.lots) } : other,
  ),
});
