import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Game } from "../game/core/game";
import { gameInShop, openAt } from "../game/core/game.fake";
import type { GameSnapshot } from "../game/core/snapshot";
import { StockReport } from "./StockReport";

// That it stays open, and keeps scroll and focus, through redraws needs a real
// browser. Here: nothing in it can shut it.

/** Orders at `minute`, so that the walk to the desk does not set the time shown. */
function order(
  game: Game,
  basket: Record<string, number>,
  { supplierId = "harbour", minute = at(7, 5) } = {},
) {
  openAt(game, "orders");
  until(game, minute);
  expect(game.dispatch({ type: "placeOrder", supplierId, basket })).toEqual({ ok: true });
}

/** 2 kg of mushrooms and 1 kg of cabbage, ¥17.00. */
const usual = { "harbour-mushrooms-2kg": 1, "harbour-napa-cabbage-1kg": 1 };

const at = (hour: number, minute = 0) => hour * 60 + minute;

/** Lets time run until `minute`. An open panel stays open. */
function until(game: Game, minute: number) {
  while (game.clock.now < minute) game.tick(0.5);
}

/** Waits for the next delivery, then checks in all that is at the door. */
function collect(game: Game) {
  openAt(game, "orders");
  game.dispatch({ type: "waitForDelivery" });
  openAt(game, "crate");
  for (const { id } of game.orderBook.waiting(game.clock.now)) {
    expect(game.dispatch({ type: "receiveOrder", orderId: id })).toEqual({ ok: true });
  }
}

function take(game: Game, from: string, foodId: string, grams: number) {
  const { fridge, crate } = game.snapshot();
  const storage = [...fridge.shelves, crate].find(({ id }) => id === from)!;
  const { lot } = storage.contents.find((portion) => portion.lot.foodId === foodId)!;
  expect(game.dispatch({ type: "take", from, lotId: lot.id, grams })).toEqual({ ok: true });
}

function put(game: Game, to: string) {
  expect(game.dispatch({ type: "put", to })).toEqual({ ok: true });
}

const draw = (game: GameSnapshot) => renderToStaticMarkup(<StockReport game={game} />);

const plain = (html: string) => html.replace(/<[^>]+>/g, "");

/** The value beside each name, in both tables, with any line under it after a "|". */
function figures(html: string): Record<string, string> {
  const rows = html.matchAll(/<th scope="row">(.*?)<\/th><td>(.*?)<\/td>/g);
  return Object.fromEntries(
    [...rows].map(([, name, cell]) => [name, cell.replace(/<span[^>]*>/, "|").replace("</span>", "")]),
  );
}

/** What the line under the food table says. */
const verdict = (html: string) => plain(html.match(/<\/table>(<p[^>]*>.*?<\/p>)/)![1]);

/** The supplier, cost, time and state of each order. */
const orderRows = (html: string) =>
  [...html.matchAll(/<li[^>]*>(.*?)<\/li>/g)].map(([, row]) =>
    row.replace(/<[^>]+>/g, "|").split("|").filter(Boolean),
  );

const food = (
  uncollected: string,
  received: string,
  stored: string,
  inHand: string,
  thrownAway: string,
) => ({
  "Paid for, not collected yet": uncollected,
  Received: received,
  "Stored in the shop": stored,
  "In hand": inHand,
  "On the stove": "0 g",
  "Cooked and served": "0 g",
  "Thrown away": thrownAway,
});

const cash = (spent: string, now: string) => ({
  "Started with": "¥40.00",
  "Spent on orders": spent,
  Earned: "¥0.00",
  "Cash now": now,
});

describe("the stock and cash report", () => {
  it("is a section named for what it shows, shut at first", () => {
    const html = draw(gameInShop().snapshot());
    expect(html).toMatch(/^<details[^>]*><summary[^>]*>Stock and cash<\/summary>/);
  });

  it("shows nothing but the starting cash in a new game", () => {
    const html = draw(gameInShop().snapshot());
    expect(figures(html)).toEqual({
      ...food("0 g", "0 g", "0 g", "0 g", "0 g"),
      ...cash("¥0.00", "¥40.00"),
    });
    expect(verdict(html)).toBe("Every gram is accounted for.");
    expect(html).toContain("No orders yet.");
    expect(orderRows(html)).toEqual([]);
  });

  it("counts an order on the way as not collected, though already paid for", () => {
    const game = gameInShop();
    order(game, usual);
    const html = draw(game.snapshot());
    expect(figures(html)).toEqual({
      ...food("3 kg", "0 g", "0 g", "0 g", "0 g"),
      ...cash("¥17.00", "¥23.00"),
    });
    expect(verdict(html)).toBe("Every gram is accounted for.");
    expect(orderRows(html)).toEqual([
      ["Riverside Produce", "¥17.00", "Ordered 7:05 AM · On the way"],
    ]);
    expect(html).not.toContain("No orders yet.");
  });

  it("still counts an order at the door as not collected", () => {
    const game = gameInShop();
    order(game, usual);
    until(game, game.clock.now + 120);
    const html = draw(game.snapshot());
    expect(figures(html)).toMatchObject({ "Paid for, not collected yet": "3 kg", Received: "0 g" });
    expect(orderRows(html)[0].at(-1)).toBe("Ordered 7:05 AM · At the door");
  });

  it("has all that was received in the fridge, the crate, the hand or the bin", () => {
    const game = gameInShop();
    order(game, usual);
    collect(game);
    // All in the crate.
    expect(figures(draw(game.snapshot()))).toMatchObject(food("0 g", "3 kg", "3 kg", "0 g", "0 g|0% of received"));

    take(game, "crate", "mushrooms", 2000);
    openAt(game, "fridge");
    put(game, "top");
    take(game, "top", "mushrooms", 200);
    openAt(game, "bin");
    put(game, "bin");
    openAt(game, "fridge");
    take(game, "top", "mushrooms", 300);
    // 1.5 kg of mushrooms on the shelf, 1 kg of cabbage in the crate.
    const html = draw(game.snapshot());
    expect(figures(html)).toEqual({
      ...food("0 g", "3 kg", "2.5 kg", "300 g", "200 g|7% of received"),
      ...cash("¥17.00", "¥23.00"),
    });
    expect(verdict(html)).toBe("Every gram is accounted for.");
    expect(orderRows(html)[0].at(-1)).toBe("Ordered 7:05 AM · Received");
  });

  it("says how much is missing when the grams do not add up", () => {
    const game = gameInShop().snapshot();
    const made: GameSnapshot = {
      ...game,
      report: { ...game.report, receivedGrams: 3000, storedGrams: 2750, binnedGrams: 200 },
    };
    const html = draw(made);
    expect(verdict(html)).toBe("50 g is missing.");
    expect(html).not.toContain("Every gram is accounted for.");
  });

  it("says when there is more food than was received", () => {
    const game = gameInShop().snapshot();
    const made: GameSnapshot = {
      ...game,
      report: { ...game.report, receivedGrams: 1000, storedGrams: 1000, carriedGrams: 1500 },
    };
    expect(verdict(draw(made))).toBe("1.5 kg more than was received.");
  });

  it("shows the cash the game has, not what it should have", () => {
    const game = gameInShop().snapshot();
    const made: GameSnapshot = {
      ...game,
      report: { ...game.report, openingCents: 4000, spentCents: 1700, cashCents: 2100 },
    };
    expect(figures(draw(made))).toMatchObject(cash("¥17.00", "¥21.00"));
  });

  it("has one row for each order, and their costs add up to what was spent", () => {
    const game = gameInShop();
    order(game, { "harbour-mushrooms-500g": 1 });
    collect(game);
    order(game, { "valley-napa-cabbage-1kg": 2 }, { supplierId: "valley", minute: at(9, 30) });
    order(game, { "harbour-napa-cabbage-1kg": 1 }, { minute: at(9, 30) });
    const html = draw(game.snapshot());
    expect(orderRows(html)).toEqual([
      ["Riverside Produce", "¥4.00", "Ordered 7:05 AM · Received"],
      ["Valley Wholesale", "¥4.80", "Ordered 9:30 AM · On the way"],
      ["Riverside Produce", "¥3.00", "Ordered 9:30 AM · On the way"],
    ]);
    const costs = orderRows(html).map(([, cost]) => Number(cost.slice(1)) * 100);
    const spent = costs.reduce((sum, cents) => sum + cents, 0);
    expect(spent).toBe(game.snapshot().report.spentCents);
    expect(figures(html)["Spent on orders"]).toBe("¥11.80");
  });

  it("names the day of an order from an earlier one", () => {
    const game = gameInShop();
    order(game, { "harbour-mushrooms-500g": 1 });
    until(game, 1440 + 60);
    expect(orderRows(draw(game.snapshot()))[0].at(-1)).toBe(
      "Ordered yesterday, 7:05 AM · At the door",
    );
  });

  it("gives no share while nothing was received", () => {
    const html = draw(gameInShop().snapshot());
    expect(figures(html)["Thrown away"]).toBe("0 g");
    expect(html).not.toContain("of received");
  });

  it("never calls a little thrown away none of what was received", () => {
    const game = gameInShop().snapshot();
    const made: GameSnapshot = {
      ...game,
      report: { ...game.report, receivedGrams: 16000, storedGrams: 15950, binnedGrams: 50 },
    };
    expect(figures(draw(made))["Thrown away"]).toBe("50 g|less than 1% of received");
  });

  it("holds nothing that a redraw could use to shut it", () => {
    const game = gameInShop();
    order(game, usual);
    const before = draw(game.snapshot());
    until(game, game.clock.now + 120);
    for (const html of [before, draw(game.snapshot())]) {
      expect(html.match(/<details[^>]*>/)![0]).not.toContain("open");
    }
  });
});

it("shows what tea cost on a line of its own, and only once some was bought", () => {
  const game = gameInShop();
  expect(figures(draw(game.snapshot()))).not.toHaveProperty("Spent on tea");
  game.cashbook.record({ id: "tea-1", at: game.clock.now, reason: "tea", cents: -100 });
  expect(figures(draw(game.snapshot()))).toMatchObject({
    "Spent on orders": "¥0.00",
    "Spent on tea": "¥1.00",
    "Cash now": "¥39.00",
  });
});
