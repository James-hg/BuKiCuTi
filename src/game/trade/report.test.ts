import { expect, it } from "vitest";
import { Game } from "../core/game";
import { gameInShop, openAt } from "../core/game.fake";

it("is all zero before the first order, with no minus sign", () => {
  // toBe tells 0 from -0.
  const { report } = new Game().snapshot();
  expect(report.spentCents).toBe(0);
  expect(report.earnedCents).toBe(0);
  expect(report).toEqual({
    receivedGrams: 0, storedGrams: 0, carriedGrams: 0, heatingGrams: 0, usedGrams: 0, binnedGrams: 0,
    openingCents: 4000, spentCents: 0, teaCents: 0, earnedCents: 0, cashCents: 4000,
  });
});

it("counts an order as spent at once, and as received only when checked in", () => {
  const game = gameInShop();
  openAt(game, "orders");
  game.dispatch({ type: "placeOrder", supplierId: "harbour", basket: { "harbour-mushrooms-500g": 2 } });
  expect(game.snapshot().report).toMatchObject({ spentCents: 800, cashCents: 3200, receivedGrams: 0 });
  game.dispatch({ type: "waitForDelivery" });
  openAt(game, "crate");
  game.dispatch({ type: "receiveOrder", orderId: "order-1" });
  expect(game.snapshot().report).toMatchObject({ spentCents: 800, receivedGrams: 1000, storedGrams: 1000 });
});
