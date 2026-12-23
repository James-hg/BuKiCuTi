import { expect, it } from "vitest";
import { mushrooms } from "./lot.fake";
import { join, Storage } from "./storage";

it("starts empty", () => {
  const shelf = new Storage("top", "Top shelf", 3000);
  expect([shelf.contents, shelf.grams, shelf.find("lot-1")]).toEqual([[], 0, undefined]);
});

it("joins food from one lot, as worn as the worse half, and keeps other lots apart", () => {
  const shelf = new Storage("top", "Top shelf");
  shelf.add(mushrooms(200, 10));
  shelf.add(mushrooms(300, 50));
  shelf.add(mushrooms(100, 0, { id: "lot-2" }));
  shelf.add(mushrooms(50, 5));
  expect(shelf.contents.map(({ lot, grams, wear }) => [lot.id, grams, wear])).toEqual([
    ["lot-1", 550, 50],
    ["lot-2", 100, 0],
  ]);
  expect(shelf.grams).toBe(650);
});

it("has room up to its limit and not a gram over", () => {
  const shelf = new Storage("top", "Top shelf", 3000);
  shelf.add(mushrooms(2500));
  expect([500, 501].map((grams) => shelf.hasRoomFor(grams))).toEqual([true, false]);
  expect(new Storage("crate", "Delivery crate").hasRoomFor(1e9)).toBe(true);
});

it("takes part of a portion, or all of it", () => {
  const shelf = new Storage("top", "Top shelf");
  shelf.add(mushrooms(500, 7));
  shelf.add(mushrooms(100, 0, { id: "lot-2" }));
  expect(shelf.remove(shelf.find("lot-1")!, 200)).toEqual(mushrooms(200, 7));
  expect(shelf.find("lot-1")!.grams).toBe(300);
  expect(shelf.remove(shelf.find("lot-1")!, 300).grams).toBe(300);
  expect(shelf.find("lot-1")).toBeUndefined();
  expect(shelf.grams).toBe(100);
});

it("wears down everything in it, without touching a list handed out before", () => {
  const shelf = new Storage("top", "Top shelf");
  shelf.add(mushrooms(500, 7));
  shelf.add(mushrooms(100, 0, { id: "lot-2" }));
  const before = shelf.contents;
  shelf.wearBy(3);
  expect(shelf.contents.map(({ wear }) => wear)).toEqual([10, 3]);
  expect(before.map(({ wear }) => wear)).toEqual([7, 0]);
});

it("joins two portions without changing either", () => {
  const [a, b] = [mushrooms(200, 90), mushrooms(300, 10)];
  expect(join(a, b)).toEqual(mushrooms(500, 90));
  expect([a.grams, b.grams]).toEqual([200, 300]);
});
