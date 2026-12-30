import { foods, type FoodId } from "../game/content/foods";
import type { GameSnapshot } from "../game/core/snapshot";
import { orderState } from "../game/trade/orderBook";
import { nextTask } from "./DayResults";
import { weight } from "./format";
import { doorNews } from "./StatusBar";
import styles from "./Return.module.css";

const TWO_WEEKS_MS = 14 * 24 * 60 * 60 * 1000;

/** Whether the player is offered the next morning on coming back. */
export const isLongAway = (awayMs: number | null): boolean => awayMs !== null && awayMs >= TWO_WEEKS_MS;

/** The food there is to use, loose and on trays, by name. */
function stock({ fridge, crate, island, hands, trays }: GameSnapshot): string {
  const stores = [...fridge.shelves, crate, island];
  const portions = [
    ...stores.flatMap(({ contents }) => contents),
    ...[...stores.flatMap((each) => each.trays), ...trays].flatMap((tray) => tray.portions),
    ...(hands ? [hands] : []),
  ];
  const grams = new Map<FoodId, number>();
  for (const each of portions) grams.set(each.lot.foodId, (grams.get(each.lot.foodId) ?? 0) + each.grams);
  const listed = [...grams].map(([foodId, total]) => `${foods[foodId].name} ${weight(total)}`);
  return listed.join(", ") || "none";
}

/** What was left unfinished. */
function waiting({ orders, now, dishes, stove, shop }: GameSnapshot): string[] {
  const count = (state: "atDoor" | "onTheWay") =>
    orders.filter((order) => orderState(order, now) === state).length;
  const onTheWay = count("onTheWay");
  return [
    (shop.phase === "open" || shop.phase === "closing") && "Lunch was still going",
    doorNews(count("atDoor")),
    onTheWay > 0 && `${onTheWay === 1 ? "1 order" : `${onTheWay} orders`} on the way`,
    stove.servings > 0 && `Broth for ${stove.servings} servings`,
    dishes.dirty > 0 && `${dishes.dirty} to wash up`,
  ].filter((line) => typeof line === "string" && line !== "") as string[];
}

/**
 * What a player back after weeks is told, under the day and the cash: stock,
 * what waits and one thing to do.
 */
export function Return({ game }: { game: GameSnapshot }) {
  const task = nextTask(game);
  return (
    <div className={styles.back}>
      <p>{`Food: ${stock(game)}`}</p>
      <p>{`Waiting: ${waiting(game).join(" · ") || "nothing"}`}</p>
      {task && <p className={styles.task}>{`Next: ${task}`}</p>}
      <p className={styles.note}>
        A next morning passes one night, however long you were away: food ages and the broth is
        poured away.
      </p>
    </div>
  );
}
