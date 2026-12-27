import { STARTING_MINUTE } from "../content/newGame";
import type { Lot, Portion } from "./food";
import type { Kitchen } from "./kitchen";

/** For tests: some mushrooms, fresh unless said otherwise. */
export function mushrooms(grams: number, wear = 0, lot: Partial<Lot> = {}): Portion {
  return {
    lot: {
      id: "lot-1",
      foodId: "mushrooms",
      supplierId: "harbour",
      orderId: "order-1",
      grams: 500,
      costCents: 400,
      arrivedAt: 540,
      ...lot,
    },
    grams,
    wear,
  };
}

/**
 * For tests: 500 g of mushrooms on the top shelf and 300 g on the lower, as two
 * lots that no order brought.
 */
export function stockFridge(kitchen: Kitchen): void {
  const [top, lower] = kitchen.fridge.shelves;
  const gift = { orderId: "starter", costCents: 0, arrivedAt: STARTING_MINUTE };
  top.add(mushrooms(500, 0, { ...gift, id: "mushroom-01", grams: 500 }));
  lower.add(mushrooms(300, 0, { ...gift, id: "mushroom-02", grams: 300 }));
}
