import { foods, type FoodId } from "../content/foods";
import { conditionOf, type Portion } from "../kitchen/food";
import type { Kitchen } from "../kitchen/kitchen";
import type { Order } from "./orderBook";

export type AlertsData = Readonly<{
  taughtBy: "book" | "supplier" | null;
  /** Warn at this many grams or fewer. A food without a level is not in here. */
  levels: Partial<Record<FoodId, number>>;
}>;

export type Grams = Partial<Record<FoodId, number>>;

export const MOST_LEVEL_GRAMS = 20_000;

export const foodIds = Object.keys(foods) as readonly FoodId[];
export const isFoodId = (id: string): id is FoodId => Object.hasOwn(foods, id);
export const isLevel = (grams: unknown): grams is number =>
  Number.isInteger(grams) && (grams as number) > 0 && (grams as number) <= MOST_LEVEL_GRAMS;

const gramsOf = (foodId: FoodId, portions: readonly Portion[]): number =>
  portions.reduce((sum, { lot, grams }) => (lot.foodId === foodId ? sum + grams : sum), 0);

/** What there is of a food to cook with: raw, on shelves, in the crate and in hand. */
export function stockOf(foodId: FoodId, kitchen: Kitchen, hands: Portion | null): number {
  const raw = [...kitchen.stores.flatMap(({ contents }) => contents), ...(hands ? [hands] : [])];
  // Spoiled food cannot be cooked.
  return gramsOf(foodId, raw.filter((each) => conditionOf(each) !== "Spoiled"));
}

/** Paid for and not yet collected, at the door or still on the way. */
export const comingOf = (foodId: FoodId, orders: readonly Order[]): number =>
  orders
    .filter(({ receivedAt }) => receivedAt === null)
    .flatMap(({ lines }) => lines)
    .reduce((sum, line) => (line.foodId === foodId ? sum + line.grams : sum), 0);

/** All that has been cooked or eaten so far, food by food. */
export const usedByFood = (kitchen: Kitchen): Grams =>
  Object.fromEntries(
    foodIds
      .map((id) => [id, gramsOf(id, kitchen.used.contents)] as const)
      .filter(([, grams]) => grams),
  );

/** The lesson on reordering, and the levels set since. */
export class Alerts {
  taughtBy: AlertsData["taughtBy"] = null;
  levels: Grams = {};

  /** Null takes the level away. */
  set(foodId: FoodId, grams: number | null): void {
    const others = { ...this.levels };
    delete others[foodId];
    this.levels = grams === null ? others : { ...others, [foodId]: grams };
  }

  save(): AlertsData {
    return { taughtBy: this.taughtBy, levels: this.levels };
  }

  /** Throws on damaged data, which makes the whole save unreadable. */
  load({ taughtBy, levels }: AlertsData): void {
    if (taughtBy !== null && taughtBy !== "book" && taughtBy !== "supplier") {
      throw new Error("Unknown teacher");
    }
    this.taughtBy = taughtBy;
    this.levels = checkedGrams(levels, isLevel);
  }
}

/** `data` as grams of known foods, each passing `sound`. Throws if it is not. */
export function checkedGrams(data: unknown, sound: (grams: unknown) => boolean): Grams {
  if (typeof data !== "object" || data === null || Array.isArray(data)) throw new Error("Not grams");
  for (const [id, grams] of Object.entries(data)) {
    if (!isFoodId(id) || !sound(grams)) throw new Error(`Damaged grams of ${id}`);
  }
  return data as Grams;
}
