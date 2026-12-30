import { brothNeeds, menu, type Need } from "../game/content/menu";
import { FIRST_OPENING } from "../game/content/service";
import type { GameSnapshot } from "../game/core/snapshot";
import type { FoodId } from "../game/content/foods";
import { conditionOf } from "../game/kitchen/food";
import { trayCondition } from "../game/kitchen/tray";
import type { Leaving } from "../game/service/guests";
import { orderState } from "../game/trade/orderBook";
import { yuan, weight } from "./format";
import styles from "./DayResults.module.css";

/** Why a guest went without eating, in words that follow a number. */
const LOST: Readonly<Record<Exclude<Leaving, "paid">, string>> = {
  waitedTooLong: "gave up waiting for their food",
  notAsked: "left before being asked",
  lineFull: "found the line full",
  turnedAway: "turned away",
  closed: "still at the door when it shut",
};

/**
 * How the day went. Nothing but a few words if no lunch was held, as there is
 * then nothing to add up.
 */
export function DayResults({ game }: { game: GameSnapshot }) {
  const { shop, result } = game;
  const { served, lost, soldCents, cafeCents, foodCents, orderedCents, teaCents, binnedGrams } = result;
  if (shop.closesAt === null) {
    return (
      <div className={styles.results}>
        <p>No lunch was held today, so there is no income from it.</p>
        {cafeCents > 0 && <p>{`The café next door paid ${yuan(cafeCents)}.`}</p>}
      </div>
    );
  }
  const reasons = Object.entries(lost) as [keyof typeof LOST, number][];
  const rows = [
    ["Guests served", served],
    ["Guests lost", reasons.reduce((sum, [, count]) => sum + count, 0)],
    ["Sales", yuan(soldCents)],
    ["What that food had cost", yuan(foodCents)],
    ["What is left of it", yuan(soldCents - foodCents)],
    ["Spent on orders", yuan(orderedCents)],
    ...(teaCents ? [["Spent on tea", yuan(teaCents)] as const] : []),
    ["Thrown away", weight(binnedGrams)],
  ] as const;
  return (
    <div className={styles.results}>
      <h3 className={styles.title}>Today</h3>
      <dl className={styles.rows}>
        {rows.map(([name, value]) => (
          <div key={name} className={styles.row}>
            <dt>{name}</dt>
            <dd>{value}</dd>
            {name === "Guests lost" &&
              reasons.map(([why, count]) => (
                <dd key={why} className={styles.why}>{`${count} ${LOST[why]}`}</dd>
              ))}
          </div>
        ))}
      </dl>
    </div>
  );
}

/** One thing worth doing next, or null. The first that applies. */
export function nextTask(game: GameSnapshot): string | null {
  const { recipe, orders, now, stove, shop, dishes, minuteOfDay } = game;
  if (!recipe.learned) return "Learn the Sichuan broth.";
  if (orders.some((order) => orderState(order, now) === "atDoor")) {
    return "Collect the delivery by the door.";
  }

  const shelves = [...game.fridge.shelves, game.island];
  const loose = [...shelves, game.crate].flatMap(({ contents }) => contents);
  if (game.hands) loose.push(game.hands);
  const have = (foodId: FoodId) =>
    loose
      .filter((each) => each.lot.foodId === foodId && conditionOf(each) !== "Spoiled")
      .reduce((sum, { grams }) => sum + grams, 0);
  const enough = (needs: readonly Need[]) => needs.every(({ foodId, grams }) => have(foodId) >= grams);

  const noBroth = !stove.servings && stove.brothReadyAt === null;
  const noTrays = ![...shelves.flatMap(({ trays }) => trays), ...game.trays].some(
    (tray) => trayCondition(tray) !== "Spoiled",
  );
  if (noBroth && enough(brothNeeds)) return "Cook a batch of broth.";

  const short = (noBroth && !enough(brothNeeds)) || (noTrays && !enough(menu.garden.needs));
  const coming = orders.some(({ receivedAt }) => receivedAt === null);
  if (short && !coming && !shop.stuck) return "Order food.";
  if (noTrays && enough(menu.garden.needs)) return "Portion a few trays.";

  const canStillOpen = shop.mayOpen || (!shop.practice && minuteOfDay < FIRST_OPENING);
  if (shop.phase === "morning" && stove.servings && canStillOpen) return "Open the shop.";
  return dishes.dirty ? "Wash up." : null;
}
