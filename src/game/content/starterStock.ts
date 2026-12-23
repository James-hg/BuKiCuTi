import type { Portion } from "../kitchen/food";
import type { Kitchen } from "../kitchen/kitchen";
import { STARTING_MINUTE } from "./newGame";

/** Fresh mushrooms that were never ordered or paid for. */
const mushrooms = (id: string, grams: number): Portion => ({
  lot: {
    id,
    foodId: "mushrooms",
    supplierId: "harbour",
    orderId: "starter",
    grams,
    costCents: 0,
    arrivedAt: STARTING_MINUTE,
  },
  grams,
  wear: 0,
});

/**
 * 500 g of mushrooms on the top shelf and 300 g on the lower, as two lots.
 * Temporary: deliveries replace it, and S2-007 deletes it.
 */
export function addStarterStock(kitchen: Kitchen): void {
  const [top, lower] = kitchen.fridge.shelves;
  top.add(mushrooms("mushroom-01", 500));
  lower.add(mushrooms("mushroom-02", 300));
}
