import { brothNeeds, menu, type Need } from "../content/menu";
import { suppliers } from "../content/suppliers";
import { conditionOf, type Portion } from "../kitchen/food";
import type { Tray } from "../kitchen/tray";
import { trayCondition } from "../kitchen/tray";
import type { Order } from "../trade/orderBook";

/** The least that `grams` of a food can be bought for. */
const cheapest = ({ foodId }: Need, grams: number): number =>
  Math.min(
    ...suppliers.flatMap(({ offers }) =>
      offers
        .filter((offer) => offer.foodId === foodId)
        .map((offer) => Math.ceil(grams / offer.grams) * offer.priceCents),
    ),
  );

/**
 * Whether the player can neither cook the simplest pot nor buy what is missing
 * for it, orders on their way included. With `hasBroth` only the food on the tray counts.
 */
export function isStuck(
  loose: readonly Portion[],
  trays: readonly Tray[],
  orders: readonly Order[],
  cashCents: number,
  hasBroth: boolean,
): boolean {
  const usable = loose.filter((each) => conditionOf(each) !== "Spoiled");
  const coming = orders.filter(({ receivedAt }) => receivedAt === null).flatMap(({ lines }) => lines);
  const hasTray = trays.some((tray) => trayCondition(tray) !== "Spoiled");
  const needs: Need[] = [...(hasBroth ? [] : brothNeeds), ...(hasTray ? [] : menu.garden.needs)];
  const cost = needs.reduce((sum, need) => {
    const here = usable.filter(({ lot }) => lot.foodId === need.foodId);
    const onTheWay = coming.filter(({ foodId }) => foodId === need.foodId);
    const grams = [...here, ...onTheWay].reduce((all, each) => all + each.grams, 0);
    return grams >= need.grams ? sum : sum + cheapest(need, need.grams - grams);
  }, 0);
  return cost > cashCents;
}
