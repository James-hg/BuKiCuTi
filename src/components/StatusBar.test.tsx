import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Game } from "../game/core/game";
import { gameInShop, openAt } from "../game/core/game.fake";
import type { GameSnapshot } from "../game/core/snapshot";
import { arrivalNews, DoorNews, doorNews, isPauseKey, lowLine, lowNews, StatusBar } from "./StatusBar";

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

describe("the Pause button", () => {
  const html = renderToStaticMarkup(<StatusBar game={base} onPause={() => {}} />);
  const [button] = html.match(/<button[\s\S]*<\/button>/)!;

  it("is a button named Pause, with P as its shortcut", () => {
    expect(button).toMatch(/^<button [^>]*type="button"/);
    expect(button).toContain('aria-label="Pause"');
    expect(button).toContain('aria-keyshortcuts="P"');
    expect(button).toMatch(/<kbd[^>]*aria-hidden="true"[^>]*>P<\/kbd>/);
  });

  it("adds no live region, and is not there with nothing to call", () => {
    expect(live(html)).toEqual([""]);
    expect(render()).not.toContain("<button");
  });
});

describe("isPauseKey", () => {
  const key = (fields: Partial<KeyboardEvent> = {}) =>
    ({
      key: "p",
      repeat: false,
      ctrlKey: false,
      metaKey: false,
      altKey: false,
      target: null,
      ...fields,
    }) as KeyboardEvent;

  it.each(["p", "P"])("takes a fresh press of %s", (pressed) => {
    expect(isPauseKey(key({ key: pressed }), base)).toBe(true);
  });

  it.each([
    ["a held key repeating", { repeat: true }],
    ["Ctrl+P", { ctrlKey: true }],
    ["Cmd+P", { metaKey: true }],
    ["Alt+P", { altKey: true }],
    ["another key", { key: "e" }],
    ["PageUp", { key: "PageUp" }],
    ["typing in a text field", { target: { closest: () => ({}) } as unknown as EventTarget }],
  ])("ignores %s", (_, fields) => {
    expect(isPauseKey(key(fields), base)).toBe(false);
  });

  it("does nothing while a panel is open", () => {
    expect(isPauseKey(key(), { ...base, panel: "orders" })).toBe(false);
  });
});

it("starts silent inside a sheet, even with a delivery already waiting", () => {
  const game = ordered();
  until(game, game.orderBook.orders[0].arrivesAt);
  const html = renderToStaticMarkup(<DoorNews game={game.snapshot()} />);
  expect(live(html)).toEqual([""]);
});

describe("low stock", () => {
  const stock = (low: readonly string[], taughtBy: "book" | null = "book"): GameSnapshot["stock"] => ({
    taughtBy,
    mayStudy: false,
    foods: base.stock.foods.map((food) => ({ ...food, low: low.includes(food.foodId) })),
  });

  it.each([
    [[], ""],
    [["mushrooms"], "Low: mushrooms"],
    [["mushrooms", "beef"], "Low: mushrooms, beef"],
    [["mushrooms", "beef", "onions"], "Low: mushrooms and 2 more"],
    [["napaCabbage", "beefBones"], "Low: cabbage, bones"],
  ] as const)("of %j is said as %j", (low, words) => {
    expect(lowLine(low)).toBe(words);
  });

  it("is a line in the bar, with a live region that starts silent", () => {
    const html = render({ stock: stock(["mushrooms"]) });
    expect(html).toMatch(/<p[^>]*aria-hidden="true">Low: mushrooms<\/p>/);
    expect(live(html)).toEqual(["", ""]);
  });

  it("is not there with nothing low", () => {
    expect(render({ stock: stock([]) })).not.toContain("Low:");
  });

  it("has news only of a food that has just fallen low", () => {
    expect(lowNews([], [], ["beef"])).toEqual(["beef"]);
    // Still low, and nothing new: left as it is, so not read again.
    const said = ["beef"] as const;
    expect(lowNews(said, ["beef"], ["beef"])).toBe(said);
    expect(lowNews(said, ["mushrooms", "beef"], ["beef"])).toBe(said);
    expect(lowNews(said, ["beef"], ["mushrooms", "beef"])).toEqual(["mushrooms"]);
    // Gone, so that it is news when it happens again.
    expect(lowNews(said, ["beef"], [])).toEqual([]);
  });
});
