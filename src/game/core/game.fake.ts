import { serviceSpots, shop, shopSpots, street } from "../content/scenes";
import type { ObjectId, Scene } from "../types";
import type { Panel } from "./snapshot";
import { Game } from "./game";

/** For tests: `scene` with each spot it does not yet offer added to its sites. */
export function furnish(scene: Scene): Scene {
  const missing = [...Object.values(shopSpots), ...Object.values(serviceSpots)].filter(
    (spot) => !scene.sites.some((site) => site.id === spot.id),
  );
  return { ...scene, sites: [...scene.sites, ...missing] };
}

/** For tests: the shop with every spot in use, before the real one has them. */
export const furnishedShop: Scene = furnish(shop);

/** For tests: both scenes, the shop furnished. */
export const scenes = { street, shop: furnishedShop };

/** For tests: a new game with the shopkeeper on the mat of the furnished shop. */
export function gameInShop(seed = 1): Game {
  const game = new Game(seed, scenes);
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
