import { foods, type FoodId } from "../content/foods";

/** One line of one delivery. Never changes, however the food is split up. */
export type Lot = Readonly<{
  id: string;
  foodId: FoodId;
  supplierId: string;
  orderId: string;
  grams: number;
  costCents: number;
  arrivedAt: number;
}>;

/** Some of a lot, in one place. `wear` grows until the food is spoiled. */
export type Portion = Readonly<{ lot: Lot; grams: number; wear: number }>;

export type Condition = "Fresh" | "Fair" | "Spoiled";

export function conditionOf({ lot, wear }: Portion): Condition {
  const { keepsFor } = foods[lot.foodId];
  if (wear >= keepsFor) return "Spoiled";
  return wear >= keepsFor / 2 ? "Fair" : "Fresh";
}

/** How much a minute at `celsius` wears food down. */
export function wearPerMinute(celsius: number): number {
  if (celsius <= 5) return 1;
  return celsius <= 12 ? 3 : 10;
}
