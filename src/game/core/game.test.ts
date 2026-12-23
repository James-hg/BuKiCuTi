import { expect, it } from "vitest";
import { conditionOf } from "../kitchen/food";
import type { Command } from "./commands";
import type { Game } from "./game";
import { gameInShop, openAt } from "./game.fake";

const FRAME = 1 / 60;
const run = (game: Game, seconds: number, frame = FRAME) => {
  for (let t = 0; t < seconds; t += frame) game.tick(frame);
};
const must = (game: Game, command: Command) => expect(game.dispatch(command)).toEqual({ ok: true });
const goTo = openAt;
const enterShop = gameInShop;
const balanced = (game: Game) => {
  const r = game.snapshot().report;
  expect(r.storedGrams + r.carriedGrams + r.binnedGrams).toBe(r.receivedGrams);
  expect(r.openingCents - r.spentCents).toBe(r.cashCents);
  return r;
};
const close: Command = { type: "closePanel" };

it("plays the whole sprint: order, wait, receive, store, take, spoil, bin", () => {
  const game = enterShop();
  goTo(game, "orders");
  must(game, { type: "placeOrder", supplierId: "harbour", basket: { "harbour-mushrooms-2kg": 1 } });
  must(game, { type: "placeOrder", supplierId: "valley", basket: { "valley-napa-cabbage-1kg": 2, "valley-mushrooms-500g": 1 } });
  expect(game.snapshot().cashCents).toBe(4000 - 1400 - 480 - 325);
  expect(game.dispatch({ type: "placeOrder", supplierId: "valley", basket: { "valley-mushrooms-2kg": 2 } })).toEqual({ ok: false, reason: "tooExpensive" });
  expect(game.dispatch({ type: "placeOrder", supplierId: "valley", basket: {} })).toEqual({ ok: false, reason: "emptyOrder" });
  for (const [id, lotId, grams, shelf] of [
    ["order-1", "order-1/harbour-mushrooms-2kg", 2000, "top"],
    ["order-2", "order-2/valley-napa-cabbage-1kg", 2000, "lower"],
  ] as const) {
    must(game, { type: "waitForDelivery" });
    must(game, close);
    goTo(game, "crate");
    must(game, { type: "receiveOrder", orderId: id });
    expect(game.dispatch({ type: "receiveOrder", orderId: id })).toEqual({ ok: false, reason: "notFound" });
    must(game, { type: "take", from: "crate", lotId, grams });
    must(game, close);
    goTo(game, "fridge");
    must(game, { type: "put", to: shelf });
    must(game, close);
    balanced(game);
    goTo(game, "orders");
  }
  expect(game.dispatch({ type: "waitForDelivery" })).toEqual({ ok: false, reason: "nothingComing" });
  expect(balanced(game).receivedGrams).toBe(4500);
  must(game, close);
  goTo(game, "fridge");
  must(game, { type: "take", from: "top", lotId: "order-1/harbour-mushrooms-2kg", grams: 200 });
  expect(game.dispatch({ type: "take", from: "lower", lotId: "order-2/valley-napa-cabbage-1kg", grams: 1 })).toEqual({ ok: false, reason: "handsFull" });
  expect(game.dispatch({ type: "take", from: "crate", lotId: "order-2/valley-mushrooms-500g", grams: 1 })).toEqual({ ok: false, reason: "notFound" });
  must(game, close);
  run(game, 200);
  expect(conditionOf(game.snapshot().hands!)).toBe("Spoiled");
  expect(conditionOf(game.snapshot().fridge.shelves[0].contents[0])).not.toBe("Spoiled");
  goTo(game, "bin");
  must(game, { type: "put", to: "bin" });
  const report = balanced(game);
  expect(report).toMatchObject({ binnedGrams: 200, storedGrams: 4300, carriedGrams: 0 });
  // Plain data: it survives a trip through JSON, as a save would need.
  expect(JSON.parse(JSON.stringify(game.snapshot()))).toEqual(game.snapshot());
});

it("refuses to overfill a shelf", () => {
  const game = enterShop();
  goTo(game, "orders");
  must(game, { type: "placeOrder", supplierId: "valley", basket: { "valley-mushrooms-2kg": 2 } });
  must(game, { type: "waitForDelivery" });
  must(game, close);
  goTo(game, "crate");
  must(game, { type: "receiveOrder", orderId: "order-1" });
  must(game, { type: "take", from: "crate", lotId: "order-1/valley-mushrooms-2kg", grams: 4000 });
  must(game, close);
  goTo(game, "fridge");
  expect(game.dispatch({ type: "put", to: "top" })).toEqual({ ok: false, reason: "noRoom" });
});

it("gives the same result at any frame rate", () => {
  const at = (frame: number) => {
    const game = enterShop();
    goTo(game, "fridge");
    const start = game.clock.now;
    while (game.clock.now < start + 60) game.tick(frame);
    return game.kitchen.fridge.actualC;
  };
  expect(at(1 / 30)).toBe(at(1 / 144));
  expect(at(1 / 60)).toBe(9);
});

it("wears food left at the door as if it had been unpacked at once", () => {
  const wearAfter = (receiveFirst: boolean) => {
    const game = enterShop();
    goTo(game, "orders");
    must(game, { type: "placeOrder", supplierId: "harbour", basket: { "harbour-mushrooms-500g": 1 } });
    must(game, { type: "waitForDelivery" });
    must(game, close);
    goTo(game, "crate");
    const until = game.clock.now + 100;
    if (receiveFirst) must(game, { type: "receiveOrder", orderId: "order-1" });
    while (game.clock.now < until) game.tick(FRAME);
    if (!receiveFirst) must(game, { type: "receiveOrder", orderId: "order-1" });
    return game.snapshot().crate.contents[0].wear;
  };
  expect(wearAfter(true)).toBe(wearAfter(false));
});

it("bumps `changes` whenever the snapshot changes, and only then", () => {
  const game = enterShop();
  let shown = game.changes;
  let last = JSON.stringify(game.snapshot());
  must(game, { type: "approach", id: "fridge" });
  shown = game.changes; last = JSON.stringify(game.snapshot());
  let quiet = 0;
  for (let i = 0; i < 600; i++) {
    game.tick(FRAME);
    const now = JSON.stringify(game.snapshot());
    expect(game.changes !== shown).toBe(now !== last);
    if (now === last) quiet++;
    shown = game.changes; last = now;
  }
  expect(quiet).toBeGreaterThan(500);
});

it("keeps thrown-away food in the bin", () => {
  const game = enterShop();
  goTo(game, "orders");
  must(game, { type: "placeOrder", supplierId: "harbour", basket: { "harbour-mushrooms-500g": 1 } });
  must(game, { type: "waitForDelivery" });
  goTo(game, "crate");
  must(game, { type: "receiveOrder", orderId: "order-1" });
  must(game, { type: "take", from: "crate", lotId: "order-1/harbour-mushrooms-500g", grams: 500 });
  goTo(game, "bin");
  must(game, { type: "put", to: "bin" });
  expect(game.dispatch({ type: "take", from: "bin", lotId: "order-1/harbour-mushrooms-500g", grams: 500 })).toEqual({ ok: false, reason: "notFound" });
  balanced(game);
});

it("ignores a frame of no length, or none at all", () => {
  const game = enterShop();
  for (const seconds of [0, -1, NaN, Infinity]) game.tick(seconds);
  expect(game.clock.now).toBe(420);
  run(game, 1.01);
  expect(game.clock.now).toBe(422);
});

it("counts minutes the same from any frame rate over a whole day", () => {
  const minutes = (frame: number) => {
    const game = enterShop();
    const frames = Math.round(720 / frame);
    for (let i = 0; i < frames; i++) game.tick(frame);
    return game.clock.now - 420;
  };
  for (const rate of [24, 30, 60, 75, 120, 144]) expect(Math.abs(minutes(1 / rate) - 1440)).toBeLessThanOrEqual(1);
});
