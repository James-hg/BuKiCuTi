import { expect, it } from "vitest";
import { Game } from "../core/game";
import { conditionOf } from "../kitchen/food";
import { addStarterStock } from "./starterStock";

const stocked = () => {
  const game = new Game();
  addStarterStock(game.kitchen);
  return game.snapshot();
};

it("puts two lots of mushrooms in the fridge, one on each shelf", () => {
  const { shelves } = stocked().fridge;
  expect(
    shelves.map(({ name, contents }) => [
      name,
      contents.map((each) => [each.lot.id, each.lot.foodId, each.grams, conditionOf(each)]),
    ]),
  ).toEqual([
    ["Top shelf", [["mushroom-01", "mushrooms", 500, "Fresh"]]],
    ["Lower shelf", [["mushroom-02", "mushrooms", 300, "Fresh"]]],
  ]);
});

it("adds exactly 800 g, none of it to the crate, the bin or the hands", () => {
  const { report, crate, hands } = stocked();
  expect(report).toMatchObject({ storedGrams: 800, carriedGrams: 0, binnedGrams: 0 });
  expect([crate.grams, hands]).toEqual([0, null]);
});

it("costs nothing, and was not received from any order", () => {
  const game = stocked();
  expect(game.cashCents).toBe(4000);
  expect(game.report.receivedGrams).toBe(0);
  // Added to 0 because the report gives -0 before any order.
  expect(game.report.spentCents + 0).toBe(0);
});
