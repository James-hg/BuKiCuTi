import { describe, expect, it } from "vitest";
import type { FoodId } from "../content/foods";
import { brothSteps } from "../content/menu";
import type { Command } from "../core/commands";
import type { Game } from "../core/game";
import { gameInShop, openAt, scenes } from "../core/game.fake";
import { loadGame, saveGame } from "../core/save";
import fixture from "../../save/day3.fixture.json";
import { foodBalance } from "./report";

const refused = (reason: string) => ({ ok: false, reason });
const ok = { ok: true };

/** Does it, and checks that the stock report still adds up. */
function act(game: Game, command: Command) {
  const reply = game.dispatch(command);
  expect(foodBalance(game.snapshot().report)).toBe(0);
  return reply;
}

const finish = (game: Game) => {
  while (game.work) game.tick(0.5);
};

/** Sleeps until the next morning. */
function sleep(game: Game): void {
  openAt(game, "sign");
  expect(game.dispatch({ type: "sleep" })).toEqual(ok);
}

/** A game on its second morning, with money to spend. */
function secondDay(): Game {
  const game = gameInShop();
  game.cashbook.record({ id: "gift", at: game.clock.now, reason: "opening", cents: 100_000 });
  sleep(game);
  return game;
}

/** A second morning on which the lesson has been taken, at the desk. */
function taught(): Game {
  const game = secondDay();
  openAt(game, "orders");
  expect(act(game, { type: "studyStock" })).toEqual(ok);
  finish(game);
  return game;
}

/** Orders one pack and leaves it in the crate. */
function deliver(game: Game, offer: string): void {
  openAt(game, "orders");
  act(game, { type: "placeOrder", supplierId: "harbour", basket: { [offer]: 1 } });
  act(game, { type: "waitForDelivery" });
  openAt(game, "crate");
  const { id } = game.orderBook.orders.at(-1)!;
  expect(act(game, { type: "receiveOrder", orderId: id })).toEqual(ok);
}

const of = (game: Game, foodId: FoodId) => game.snapshot().stock.foods.find((each) => each.foodId === foodId)!;

const setAlert = (game: Game, grams: number | null, foodId: FoodId = "mushrooms") =>
  act(game, { type: "setAlert", foodId, grams });

describe("the lesson", () => {
  it.each([
    ["book", "book"],
    ["orders", "supplier"],
  ] as const)("takes 15 minutes at the %s, and the source is kept", (spot, teacher) => {
    const game = secondDay();
    openAt(game, spot);
    expect(game.snapshot().stock).toMatchObject({ taughtBy: null, mayStudy: true });
    const { now } = game.clock;
    expect(act(game, { type: "studyStock" })).toEqual(ok);
    expect(game.work).toEqual({ what: "studyStock", from: now, until: now + 15 });
    expect(act(game, { type: "studyStock" })).toEqual(refused("busy"));
    finish(game);
    expect(game.snapshot().stock).toMatchObject({ taughtBy: teacher, mayStudy: false });
    openAt(game, spot === "book" ? "orders" : "book");
    expect(act(game, { type: "studyStock" })).toEqual(refused("notNow"));
  });

  it("is not to be had on day 1, not even after midnight", () => {
    const game = gameInShop();
    for (const spot of ["book", "orders"] as const) {
      openAt(game, spot);
      expect(game.snapshot().stock.mayStudy).toBe(false);
      expect(act(game, { type: "studyStock" })).toEqual(refused("notNow"));
    }
    // Still up past midnight: the second morning has not come.
    while (game.clock.day === 1) game.tick(60);
    expect(game.snapshot().stock.mayStudy).toBe(false);
    expect(act(game, { type: "studyStock" })).toEqual(refused("notNow"));
    while (game.clock.minuteOfDay < 7 * 60) game.tick(10);
    expect(game.snapshot().stock.mayStudy).toBe(true);
  });

  it("is refused anywhere else", () => {
    const game = secondDay();
    for (const spot of ["fridge", "stove", "sign", "crate"] as const) {
      openAt(game, spot);
      expect(act(game, { type: "studyStock" })).toEqual(refused("notNow"));
    }
    game.dispatch({ type: "closePanel" });
    expect(act(game, { type: "studyStock" })).toEqual(refused("notNow"));
  });
});

describe("setting a level", () => {
  it("is refused before the lesson", () => {
    const game = secondDay();
    openAt(game, "orders");
    expect(setAlert(game, 500)).toEqual(refused("notNow"));
  });

  it("is refused away from the desk", () => {
    const game = taught();
    openAt(game, "book");
    expect(setAlert(game, 500)).toEqual(refused("notNow"));
    game.dispatch({ type: "closePanel" });
    expect(setAlert(game, 500)).toEqual(refused("notNow"));
  });

  it.each([0, -100, 0.5, NaN, Infinity, 20_001])("refuses %s g", (grams) => {
    const game = taught();
    expect(setAlert(game, grams)).toEqual(refused("badAmount"));
    expect(of(game, "mushrooms").level).toBeNull();
  });

  it("takes 1 g and 20 kg, and null takes the alert away", () => {
    const game = taught();
    for (const grams of [1, 20_000]) {
      expect(setAlert(game, grams)).toEqual(ok);
      expect(of(game, "mushrooms").level).toBe(grams);
    }
    expect(setAlert(game, null)).toEqual(ok);
    expect(of(game, "mushrooms")).toMatchObject({ level: null, low: false });
    expect(game.alerts.levels).toEqual({});
  });

  it("refuses an unknown food", () => {
    const game = taught();
    expect(setAlert(game, 500, "soup" as FoodId)).toEqual(refused("notFound"));
    expect(setAlert(game, 500, "toString" as FoodId)).toEqual(refused("notFound"));
  });
});

describe("low stock", () => {
  it("is low at the level and under it, not over it", () => {
    const game = taught();
    deliver(game, "harbour-mushrooms-500g");
    openAt(game, "orders");
    for (const [level, low] of [[499, false], [500, true], [600, true]] as const) {
      setAlert(game, level);
      expect(of(game, "mushrooms")).toMatchObject({ grams: 500, comingGrams: 0, low });
    }
  });

  it("is low with a level and nothing left, and never without a level", () => {
    const game = taught();
    expect(game.snapshot().stock.foods.map(({ low }) => low)).toEqual([false, false, false, false, false]);
    setAlert(game, 100);
    expect(of(game, "mushrooms")).toMatchObject({ grams: 0, low: true });
  });

  it("counts what is coming, on the way and at the door", () => {
    const game = taught();
    setAlert(game, 400);
    act(game, { type: "placeOrder", supplierId: "harbour", basket: { "harbour-mushrooms-500g": 1 } });
    expect(of(game, "mushrooms")).toMatchObject({ grams: 0, comingGrams: 500, low: false });
    act(game, { type: "waitForDelivery" });
    expect(game.orderBook.waiting(game.clock.now)).toHaveLength(1);
    expect(of(game, "mushrooms")).toMatchObject({ grams: 0, comingGrams: 500, low: false });
    openAt(game, "crate");
    act(game, { type: "receiveOrder", orderId: "order-1" });
    expect(of(game, "mushrooms")).toMatchObject({ grams: 500, comingGrams: 0, low: false });
  });

  it("counts crate, hand, shelf and island, and neither trays nor the bin nor spoiled food", () => {
    const game = taught();
    deliver(game, "harbour-mushrooms-500g");
    const { id } = game.kitchen.crate.contents[0].lot;
    const grams = () => of(game, "mushrooms").grams;
    act(game, { type: "take", from: "crate", lotId: id, grams: 200 });
    expect(grams()).toBe(500);
    openAt(game, "fridge");
    act(game, { type: "put", to: "top" });
    expect(grams()).toBe(500);
    openAt(game, "crate");
    act(game, { type: "take", from: "crate", lotId: id, grams: 300 });
    openAt(game, "bin");
    act(game, { type: "put", to: "bin" });
    expect(grams()).toBe(200);
    openAt(game, "fridge");
    act(game, { type: "take", from: "top", lotId: id, grams: 200 });
    openAt(game, "island");
    act(game, { type: "put", to: "island" });
    expect(grams()).toBe(200);
    // On a tray it is spoken for.
    game.kitchen.island.addTray({ id: "tray-x", potId: "mushroom", portions: game.kitchen.island.contents });
    game.kitchen.island.load({ contents: [], trays: game.kitchen.island.trays });
    expect(grams()).toBe(0);
  });

  it("does not count food that has spoiled", () => {
    const game = taught();
    deliver(game, "harbour-mushrooms-500g");
    game.kitchen.crate.wearBy(1_000_000);
    expect(of(game, "mushrooms").grams).toBe(0);
  });
});

describe("what a day uses", () => {
  it("is what was cooked, averaged over the days that are over", () => {
    const game = secondDay();
    expect(of(game, "onions").usedPerDay).toBe(0);
    deliver(game, "harbour-onions-1kg");
    deliver(game, "harbour-beef-bones-1kg");
    openAt(game, "orders");
    act(game, { type: "placeOrder", supplierId: "harbour", basket: {} });
    openAt(game, "book");
    act(game, { type: "study" });
    finish(game);
    openAt(game, "stove");
    act(game, { type: "practise", steps: brothSteps });
    finish(game);
    openAt(game, "crate");
    for (const { lot, grams } of [...game.kitchen.crate.contents]) {
      act(game, { type: "take", from: "crate", lotId: lot.id, grams });
      openAt(game, "island");
      act(game, { type: "put", to: "island" });
      openAt(game, "crate");
    }
    openAt(game, "stove");
    expect(act(game, { type: "cookBroth" })).toEqual(ok);
    const used = game.kitchen.used.contents.find(({ lot }) => lot.foodId === "onions")!.grams;
    // Not over yet.
    expect(of(game, "onions").usedPerDay).toBe(0);
    finish(game);
    sleep(game);
    expect(of(game, "onions").usedPerDay).toBe(Math.round(used / 2));
    sleep(game);
    expect(of(game, "onions").usedPerDay).toBe(Math.round(used / 3));
  });
});

describe("saving", () => {
  const copyOf = (game: Game) => JSON.parse(JSON.stringify(saveGame(game)));

  it("keeps the teacher and the levels, and stays at version 1", () => {
    const game = taught();
    setAlert(game, 700);
    setAlert(game, 300, "beef");
    const data = copyOf(game);
    expect(data.version).toBe(1);
    expect(loadGame(data, scenes)!.snapshot().stock).toEqual(game.snapshot().stock);
  });

  it("keeps a lesson under way", () => {
    const game = secondDay();
    openAt(game, "book");
    act(game, { type: "studyStock" });
    const again = loadGame(copyOf(game), scenes)!;
    expect(again.work).toMatchObject({ what: "studyStock" });
  });

  it("opens a save from before this, as not learned", () => {
    expect(fixture.data).not.toHaveProperty("alerts");
    const game = loadGame(fixture.data)!;
    expect(game).not.toBeNull();
    expect(game.snapshot().stock).toMatchObject({ taughtBy: null, mayStudy: true });
    expect(game.snapshot().stock.foods.every(({ level, low }) => level === null && !low)).toBe(true);
  });

  it.each<[string, object]>([
    ["no alerts at all", { alerts: null }],
    ["an unknown teacher", { alerts: { taughtBy: "cook", levels: {} } }],
    ["no levels", { alerts: { taughtBy: "book" } }],
    ["levels in a list", { alerts: { taughtBy: "book", levels: [] } }],
    ["a level of nothing", { alerts: { taughtBy: "book", levels: { beef: 0 } } }],
    ["a level in words", { alerts: { taughtBy: "book", levels: { beef: "500" } } }],
    ["a level over 20 kg", { alerts: { taughtBy: "book", levels: { beef: 20_001 } } }],
    ["a level for an unknown food", { alerts: { taughtBy: "book", levels: { soup: 100 } } }],
    ["damaged use", { usedBefore: { beef: -1 } }],
    ["use in words", { usedBefore: "none" }],
  ])("cannot read a save with %s", (_, damage) => {
    expect(loadGame({ ...copyOf(taught()), ...damage }, scenes)).toBeNull();
  });
});
