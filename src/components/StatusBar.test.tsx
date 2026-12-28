import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { Game } from "../game/core/game";
import { gameInShop, openAt } from "../game/core/game.fake";
import type { GameSnapshot } from "../game/core/snapshot";
import { arrivalNews, DoorNews, doorNews, StatusBar } from "./StatusBar";

// Its place, and clicks passing through it, are checked in a browser.
const base = new Game().snapshot();
const render = (changed: Partial<GameSnapshot> = {}) =>
  renderToStaticMarkup(<StatusBar game={{ ...base, ...changed }} />);

/** The text of each line. */
const lines = (html: string) => [...html.matchAll(/<p>(.*?)<\/p>/g)].map(([, text]) => text);

it("says the day, the time and the cash of a new game", () => {
  expect(lines(render())).toEqual(["Day 1 · 7:00 AM", "$40.00"]);
});

it.each([
  [424, "Day 1 · 7:00 AM"],
  [425, "Day 1 · 7:05 AM"],
  [429, "Day 1 · 7:05 AM"],
])("shows minute %i in steps of five, rounded down", (minuteOfDay, text) => {
  expect(lines(render({ minuteOfDay }))[0]).toBe(text);
});

it("shows a new day from midnight", () => {
  expect(lines(render({ day: 2, minuteOfDay: 0 }))[0]).toBe("Day 2 · 12:00 AM");
});

it("shows the cash left after spending", () => {
  expect(lines(render({ cashCents: 2300 }))[1]).toBe("$23.00");
});

/** The words of each live region. */
const live = (html: string) =>
  [...html.matchAll(/<p[^>]*(?:aria-live|role="(?:status|alert|timer|log)")[^>]*>(.*?)<\/p>/g)].map(
    ([, text]) => text,
  );

it("has one live region, for deliveries, there before it has anything to say", () => {
  const html = render();
  expect(live(html)).toEqual([""]);
  expect(html.match(/aria-live|role="/g)).toHaveLength(1);
  // The time and the cash are outside it: they must not be read as they change.
  expect(lines(html)).toEqual(["Day 1 · 7:00 AM", "$40.00"]);
});

/** A game whose orders, two from Harbour and one from Valley, were all placed at once. */
function ordered() {
  const game = gameInShop();
  openAt(game, "orders");
  for (const supplierId of ["harbour", "harbour", "valley"]) {
    game.dispatch({
      type: "placeOrder",
      supplierId,
      basket: { [`${supplierId}-napa-cabbage-1kg`]: 1 },
    });
  }
  game.dispatch({ type: "closePanel" });
  return game;
}

const until = (game: Game, at: number) => {
  while (game.clock.now < at) game.tick(0.5);
};
const bar = (game: Game) => live(renderToStaticMarkup(<StatusBar game={game.snapshot()} />))[0];

it("says when a delivery is at the door, counts them, and stops once they are checked in", () => {
  const game = ordered();
  const [first, , third] = game.orderBook.orders;
  until(game, first.arrivesAt - 1);
  expect(bar(game)).toBe("");
  // Two placed in the same minute arrive in the same minute.
  until(game, first.arrivesAt);
  expect(bar(game)).toBe("2 deliveries at the door");
  openAt(game, "crate");
  game.dispatch({ type: "receiveOrder", orderId: "order-1" });
  expect(bar(game)).toBe("Delivery at the door");
  game.dispatch({ type: "receiveOrder", orderId: "order-2" });
  expect(bar(game)).toBe("");
  until(game, third.arrivesAt);
  expect(bar(game)).toBe("Delivery at the door");
});

it.each([
  [0, ""],
  [1, "Delivery at the door"],
  [2, "2 deliveries at the door"],
  [3, "3 deliveries at the door"],
])("puts %i waiting into words", (count, words) => {
  expect(doorNews(count)).toBe(words);
});

it.each([
  [0, 1, "Delivery at the door"],
  [1, 2, "2 deliveries at the door"],
  [0, 2, "2 deliveries at the door"],
  [2, 1, ""],
  [1, 0, ""],
])("tells of arrivals only, from %i waiting to %i", (before, after, words) => {
  expect(arrivalNews(before, after)).toBe(words);
});

it("starts silent inside a sheet, even with a delivery already waiting", () => {
  const game = ordered();
  until(game, game.orderBook.orders[0].arrivesAt);
  const html = renderToStaticMarkup(<DoorNews game={game.snapshot()} />);
  expect(live(html)).toEqual([""]);
});
