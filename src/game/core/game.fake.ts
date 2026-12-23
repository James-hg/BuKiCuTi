import { shop } from "../content/scenes";
import type { Cell, ObjectId, Scene, Site } from "../types";
import type { Panel } from "./snapshot";
import { Game } from "./game";

const cell = (x: number, y: number): Cell => ({ x, y });
const SPOTS: readonly Site[] = [
  { id: "orders", cell: cell(0, 5), approach: cell(0, 6), label: "Order food" },
  { id: "crate", cell: cell(4, 7), approach: cell(4, 6), label: "Check deliveries" },
  { id: "bin", cell: cell(9, 4), approach: cell(8, 4), label: "Use bin" },
];

/** For tests: the shop with every spot in it, before the real one has them. */
export const furnishedShop: Scene = {
  ...shop,
  blocked: [...shop.blocked, ...SPOTS.map((spot) => spot.cell)],
  sites: [...shop.sites, ...SPOTS],
};

/** For tests: a new game with the shopkeeper on the mat of the furnished shop. */
export function gameInShop(): Game {
  const game = new Game();
  game.shopkeeper.enter(furnishedShop, furnishedShop.spawn);
  return game;
}

/** For tests: walks to a spot and opens it. */
export function openAt(game: Game, id: ObjectId & Panel): void {
  if (game.panel) game.dispatch({ type: "closePanel" });
  game.dispatch({ type: "approach", id });
  for (let i = 0; i < 2000 && game.snapshot().prompt?.id !== id; i++) game.tick(1 / 60);
  const reply = game.dispatch({ type: "interact" });
  if (!reply.ok) throw new Error(`Could not open ${id}: ${reply.reason}`);
}
