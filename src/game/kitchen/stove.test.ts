import { expect, it } from "vitest";
import { Dishes } from "./dishes";
import { mushrooms } from "./lot.fake";
import { isBrothOrder, Recipe } from "./recipe";
import { missingFood, Storage } from "./storage";
import { potState, Stove } from "./stove";
import { trayAge, trayCondition, trayGrams, wearTray, type Tray } from "./tray";

const tray = (id = "tray-1", wear = 0): Tray => ({
  id,
  potId: "mushroom",
  portions: [
    mushrooms(250, wear, { id: "cabbage", foodId: "napaCabbage" }),
    mushrooms(125, wear),
  ],
});

it("simmers a batch for 90 minutes, and only then can it be served", () => {
  const stove = new Stove();
  stove.simmer(100);
  expect(stove.hasRoomForBroth).toBe(false);
  stove.passMinute(189);
  expect(stove.servings).toBe(0);
  stove.passMinute(190);
  expect([stove.servings, stove.brothReadyAt]).toEqual([8, null]);
  stove.passMinute(191);
  expect(stove.servings).toBe(8);
});

it("takes a second batch while up to 8 servings are left, never a third", () => {
  const stove = new Stove();
  stove.servings = 8;
  expect(stove.hasRoomForBroth).toBe(true);
  stove.simmer(0);
  stove.passMinute(90);
  expect(stove.servings).toBe(16);
  expect(stove.hasRoomForBroth).toBe(false);
  stove.servings = 9;
  expect(stove.hasRoomForBroth).toBe(false);
});

it("heats a pot in 10 minutes and spoils it 20 after that", () => {
  const stove = new Stove();
  stove.servings = 2;
  stove.heat(tray(), 50);
  const [pot] = stove.pots;
  expect([59, 60, 79, 80].map((now) => potState(pot, now))).toEqual(["heating", "ready", "ready", "overdone"]);
  expect(stove.servings).toBe(1);
  expect(stove.lift(pot, 79).overdone).toBe(false);
  expect(stove.pots).toEqual([]);
});

it("has two burners", () => {
  const stove = new Stove();
  stove.servings = 8;
  stove.heat(tray("a"), 0);
  expect(stove.hasFreeBurner).toBe(true);
  stove.heat(tray("b"), 0);
  expect(stove.hasFreeBurner).toBe(false);
});

it("pours the old broth away, a simmering batch included", () => {
  const stove = new Stove();
  stove.servings = 3;
  stove.simmer(0);
  stove.pourAway();
  stove.passMinute(200);
  expect([stove.servings, stove.brothReadyAt]).toEqual([0, null]);
});

it("learns the broth from the right order, and from no other", () => {
  const recipe = new Recipe();
  recipe.practise(["addBones", "brownOnions", "addWater", "simmer"]);
  expect([recipe.lastTry, recipe.learned, recipe.tries]).toEqual(["burnt", false, 1]);
  recipe.practise(["brownOnions", "addBones", "addWater", "simmer"]);
  expect([recipe.lastTry, recipe.learned, recipe.tries]).toEqual(["good", true, 2]);
});

it("knows an order of steps from a wrong list", () => {
  expect(isBrothOrder(["simmer", "addWater", "addBones", "brownOnions"])).toBe(true);
  expect(isBrothOrder(["simmer", "simmer", "addBones", "brownOnions"])).toBe(false);
  expect(isBrothOrder(["brownOnions", "addBones", "addWater"])).toBe(false);
  expect(isBrothOrder([])).toBe(false);
});

it("counts every set of dishes as clean, dirty or in use", () => {
  const dishes = new Dishes();
  dishes.use();
  dishes.use();
  dishes.bringBack();
  expect([dishes.clean, dishes.dirty]).toEqual([6, 1]);
  dishes.wash();
  expect([dishes.clean, dishes.dirty]).toEqual([7, 0]);
});

it("ages a tray as a whole, and judges it by its worst food", () => {
  expect(trayGrams(tray())).toBe(375);
  // Mushrooms keep half as long as cabbage.
  expect([0, 1999, 2000, 3999, 4000].map((wear) => trayCondition(tray("t", wear)))).toEqual([
    "Fresh", "Fresh", "Fair", "Fair", "Spoiled",
  ]);
  expect(trayAge(wearTray(tray(), 1000))).toBe(0.25);
});

it("weighs out the oldest food first, from several lots, and nothing spoiled", () => {
  const island = new Storage("island", "Prep island");
  island.add(mushrooms(100, 10, { id: "young" }));
  island.add(mushrooms(80, 500, { id: "old" }));
  island.add(mushrooms(900, 4000, { id: "spoiled" }));
  const out = island.weighOut([{ foodId: "mushrooms", grams: 125 }])!;
  expect(out.map(({ lot, grams }) => [lot.id, grams])).toEqual([["old", 80], ["young", 45]]);
  expect(island.contents.map(({ lot, grams }) => [lot.id, grams])).toEqual([["young", 55], ["spoiled", 900]]);
});

it("says what is short and by how much, spoiled food aside", () => {
  const here = [mushrooms(100), mushrooms(20, 0, { id: "more" }), mushrooms(900, 4000, { id: "spoiled" })];
  const needs = [{ foodId: "mushrooms", grams: 125 }, { foodId: "beef", grams: 200 }] as const;
  expect(missingFood(here, needs)).toEqual([{ foodId: "mushrooms", grams: 5 }, needs[1]]);
  expect(missingFood([mushrooms(125)], [needs[0]])).toEqual([]);
});

it("weighs out nothing at all when one food is short", () => {
  const island = new Storage("island", "Prep island");
  island.add(mushrooms(500));
  island.add(mushrooms(249, 0, { id: "cabbage", foodId: "napaCabbage" }));
  const before = island.save();
  expect(island.weighOut([{ foodId: "mushrooms", grams: 125 }, { foodId: "napaCabbage", grams: 250 }])).toBeNull();
  expect(island.save()).toEqual(before);
});

it("counts trays in a shelf's weight, and wears them with the rest", () => {
  const shelf = new Storage("top", "Top shelf", 1000);
  shelf.add(mushrooms(300));
  shelf.addTray(tray());
  expect([shelf.grams, shelf.hasRoomFor(325), shelf.hasRoomFor(326)]).toEqual([675, true, false]);
  shelf.wearBy(7);
  expect([shelf.contents[0].wear, shelf.trays[0].portions[0].wear]).toEqual([7, 7]);
  shelf.removeTray(shelf.trays[0]);
  expect(shelf.grams).toBe(300);
});
