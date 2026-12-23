import type { Lot, Portion } from "./food";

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
