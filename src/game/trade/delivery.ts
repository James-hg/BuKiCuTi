import { foods } from "../content/foods";
import { ROOM_C } from "../content/newGame";
import type { Supplier } from "../content/suppliers";
import { wearPerMinute, type Portion } from "../kitchen/food";
import type { Order } from "./orderBook";

/** The food in a delivery, one lot per line, as it is when checked in at `now`. */
export function unpack(order: Order, supplier: Supplier, now: number): Portion[] {
  // It stood at the door, unrefrigerated, until somebody came.
  const waited = (now - order.arrivesAt) * wearPerMinute(ROOM_C);
  return order.lines.map(({ offerId, foodId, grams, costCents }) => ({
    lot: {
      id: `${order.id}/${offerId}`,
      foodId,
      supplierId: supplier.id,
      orderId: order.id,
      grams,
      costCents,
      arrivedAt: order.arrivesAt,
    },
    grams,
    // Standard goods arrive a quarter of the way to spoiling.
    wear: waited + (supplier.quality === "Fresh" ? 0 : foods[foodId].keepsFor / 4),
  }));
}
