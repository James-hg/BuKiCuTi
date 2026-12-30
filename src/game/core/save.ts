import type { KitchenData } from "../kitchen/kitchen";
import type { DayData } from "../service/day";
import type { GuestsData } from "../service/guests";
import type { StorySave } from "../story/story";
import { checkedGrams, usedByFood, type AlertsData, type Grams } from "../trade/alerts";
import type { CashEntry } from "../trade/cashbook";
import type { Order } from "../trade/orderBook";
import { foodBalance } from "../trade/report";
import type { Scene, SceneId } from "../types";
import type { ShopkeeperData } from "../world/shopkeeper";
import type { ClockData } from "./clock";
import { Game, SCENES } from "./game";
import type { Work } from "./snapshot";

/** Goes up when an older save can no longer be read as it is. */
export const SAVE_VERSION = 1;

/** One whole game as plain data. What is open on the screen is not part of it. */
export type GameData = Readonly<{
  version: typeof SAVE_VERSION;
  seed: number;
  traysMade: number;
  clock: ClockData;
  cash: readonly CashEntry[];
  orders: readonly Order[];
  shopkeeper: ShopkeeperData;
  kitchen: KitchenData;
  guests: GuestsData;
  day: DayData;
  work: Work | null;
  /** These two are missing from saves made before low stock alerts. */
  alerts?: AlertsData;
  usedBefore?: Grams;
  /** Missing from saves made before the story. */
  story?: StorySave;
}>;

export function saveGame(game: Game): GameData {
  return {
    version: SAVE_VERSION,
    seed: game.seed,
    traysMade: game.traysMade,
    clock: game.clock.save(),
    cash: game.cashbook.entries,
    orders: game.orderBook.orders,
    shopkeeper: game.shopkeeper.save(),
    kitchen: game.kitchen.save(),
    guests: game.guests.save(),
    day: game.day.save(),
    work: game.work,
    alerts: game.alerts.save(),
    usedBefore: game.usedBefore,
    story: game.story.save(),
  };
}

/**
 * The game that was saved, with every panel shut. Null if `data` is not a save
 * this version can read, or if food or money in it does not add up.
 */
export function loadGame(data: unknown, scenes: Readonly<Record<SceneId, Scene>> = SCENES): Game | null {
  if ((data as GameData | null)?.version !== SAVE_VERSION) return null;
  try {
    const saved = data as GameData;
    const game = new Game(saved.seed, scenes);
    game.traysMade = saved.traysMade;
    game.clock.load(saved.clock);
    game.cashbook.load(saved.cash);
    game.orderBook.load(saved.orders);
    game.shopkeeper.load(saved.shopkeeper, scenes[saved.shopkeeper.scene]);
    game.kitchen.load(saved.kitchen);
    game.guests.load(saved.guests);
    game.day.load(saved.day);
    game.work = saved.work;
    if (saved.alerts !== undefined) game.alerts.load(saved.alerts);
    if (saved.story !== undefined) game.story.load(saved.story);
    // An older save has no count from this morning. What is used by now stands in until the next.
    game.usedBefore =
      saved.usedBefore === undefined
        ? usedByFood(game.kitchen)
        : checkedGrams(saved.usedBefore, (grams) => Number.isInteger(grams) && (grams as number) > 0);
    const { now, cashCents, report } = game.snapshot();
    const sound = Number.isInteger(now) && cashCents >= 0 && foodBalance(report) === 0;
    return sound ? game : null;
  } catch {
    // Something is missing or of the wrong kind.
    return null;
  }
}
