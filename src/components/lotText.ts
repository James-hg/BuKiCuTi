/** What the screen calls a lot. */

import { foods } from "../game/content/foods";
import { suppliers } from "../game/content/suppliers";
import type { Lot } from "../game/kitchen/food";
import { dollars, weight, when } from "./format";

export const lotName = ({ foodId }: Lot): string => foods[foodId].name;

/**
 * What tells a lot from another of the same food: who sold it, when it came, and
 * how much was bought for how much.
 */
export function lotOrigin(
  { supplierId, arrivedAt, grams, costCents }: Lot,
  now: number,
): string {
  const { name } = suppliers.find(({ id }) => id === supplierId)!;
  return `${name}, ${when(now, arrivedAt)} · ${weight(grams)} for ${dollars(costCents)}`;
}
