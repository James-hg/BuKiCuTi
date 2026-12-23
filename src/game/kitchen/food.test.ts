import { expect, it } from "vitest";
import { conditionOf, wearPerMinute } from "./food";
import { mushrooms } from "./lot.fake";

it("turns fair at half its life and spoils at the end of it", () => {
  const at = (wear: number) => conditionOf(mushrooms(100, wear));
  expect([0, 1999].map(at)).toEqual(["Fresh", "Fresh"]);
  expect([2000, 3999].map(at)).toEqual(["Fair", "Fair"]);
  expect([4000, 99999].map(at)).toEqual(["Spoiled", "Spoiled"]);
});

it("keeps napa cabbage twice as long", () => {
  const cabbage = (wear: number) => conditionOf(mushrooms(100, wear, { foodId: "napaCabbage" }));
  expect([3999, 4000, 7999, 8000].map(cabbage)).toEqual(["Fresh", "Fair", "Fair", "Spoiled"]);
});

it("wears food faster in the warm", () => {
  expect([1, 5].map(wearPerMinute)).toEqual([1, 1]);
  expect([5.1, 12].map(wearPerMinute)).toEqual([3, 3]);
  expect([12.1, 20].map(wearPerMinute)).toEqual([10, 10]);
});
