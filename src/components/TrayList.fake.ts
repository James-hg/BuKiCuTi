import { menu, type PotId } from "../game/content/menu";
import type { Tray } from "../game/kitchen/tray";

/** For tests: a whole tray for `potId`, fresh unless said otherwise. */
export function tray(id: string, potId: PotId, wear = 0): Tray {
  return {
    id,
    potId,
    portions: menu[potId].needs.map(({ foodId, grams }) => ({
      lot: {
        id: `${id}-${foodId}`,
        foodId,
        supplierId: "harbour",
        orderId: "order-1",
        grams,
        costCents: 100,
        arrivedAt: 540,
      },
      grams,
      wear,
    })),
  };
}
