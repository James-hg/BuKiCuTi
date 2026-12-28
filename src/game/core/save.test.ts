import { expect, it } from "vitest";
import { Game } from "./game";
import { gameInShop, openAt, scenes } from "./game.fake";
import { loadGame, saveGame } from "./save";

const copyOf = (game: Game) => JSON.parse(JSON.stringify(saveGame(game)));

it("brings back a new game", () => {
  const game = new Game(7);
  const again = loadGame(copyOf(game))!;
  expect(again.snapshot()).toEqual(game.snapshot());
  expect(again.seed).toBe(7);
});

it("walks on in mid-step", () => {
  const game = gameInShop();
  game.dispatch({ type: "approach", id: "fridge" });
  game.tick(0.55);
  const again = loadGame(copyOf(game), scenes)!;
  expect(again.shopkeeper.actor).toEqual(game.shopkeeper.actor);
  for (const each of [game, again]) each.tick(5);
  expect(again.shopkeeper.site?.id).toBe("fridge");
  expect(again.snapshot()).toEqual(game.snapshot());
});

it("shuts what was open, the fridge door included", () => {
  const game = gameInShop();
  openAt(game, "fridge");
  const again = loadGame(copyOf(game), scenes)!;
  expect(again.snapshot()).toMatchObject({ panel: null, fridge: { doorOpen: false } });
});

it("does not change the game it saves", () => {
  const game = gameInShop();
  const data = saveGame(game);
  const before = JSON.stringify(data);
  openAt(game, "orders");
  game.dispatch({ type: "placeOrder", supplierId: "harbour", basket: { "harbour-mushrooms-500g": 1 } });
  game.dispatch({ type: "waitForDelivery" });
  expect(JSON.stringify(data)).toBe(before);
});

it("keeps work under way", () => {
  const game = gameInShop();
  openAt(game, "book");
  game.dispatch({ type: "study" });
  const again = loadGame(copyOf(game), scenes)!;
  expect(again.dispatch({ type: "walk", goal: { x: 6, y: 6 } })).toEqual({ ok: false, reason: "busy" });
  again.tick(10);
  expect(again.work).toBeNull();
});

it.each<[string, unknown]>([
  ["nothing", null],
  ["undefined", undefined],
  ["text", "save"],
  ["an empty object", {}],
  ["another version", { ...copyOf(new Game()), version: 2 }],
  ["no kitchen", { ...copyOf(new Game()), kitchen: undefined }],
  ["an unknown scene", { ...copyOf(new Game()), shopkeeper: { ...copyOf(new Game()).shopkeeper, scene: "moon" } }],
  ["a clock that has no time", { ...copyOf(new Game()), clock: { spare: 0 } }],
  ["less than no cash", { ...copyOf(new Game()), cash: [{ id: "opening", at: 0, reason: "opening", cents: -5 }] }],
])("refuses a save that is %s", (_, data) => {
  expect(loadGame(data)).toBeNull();
});

it("refuses a save in which food has gone missing", () => {
  const game = gameInShop();
  openAt(game, "orders");
  game.dispatch({ type: "placeOrder", supplierId: "harbour", basket: { "harbour-mushrooms-500g": 1 } });
  game.dispatch({ type: "waitForDelivery" });
  openAt(game, "crate");
  game.dispatch({ type: "receiveOrder", orderId: "order-1" });
  const data = copyOf(game);
  expect(loadGame(data, scenes)).not.toBeNull();
  data.kitchen.crate.contents[0].grams -= 1;
  expect(loadGame(data, scenes)).toBeNull();
});
