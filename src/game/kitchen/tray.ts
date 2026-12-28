import { foods } from "../content/foods";
import type { PotId } from "../content/menu";
import { conditionOf, type Condition, type Portion } from "./food";

/** Everything for one pot, weighed out. It moves as one and ages as one. */
export type Tray = Readonly<{ id: string; potId: PotId; portions: readonly Portion[] }>;

export const trayGrams = ({ portions }: Tray): number =>
  portions.reduce((sum, { grams }) => sum + grams, 0);

/** As good as the worst thing on it. */
export function trayCondition({ portions }: Tray): Condition {
  const conditions = portions.map(conditionOf);
  return conditions.find((each) => each === "Spoiled") ?? conditions.find((each) => each === "Fair") ?? "Fresh";
}

/** How near its worst portion is to spoiling: 1 is spoiled. */
export const trayAge = ({ portions }: Tray): number =>
  Math.max(...portions.map(({ lot, wear }) => wear / foods[lot.foodId].keepsFor));

export const wearTray = (tray: Tray, amount: number): Tray => ({
  ...tray,
  portions: tray.portions.map((each) => ({ ...each, wear: each.wear + amount })),
});
