import { Container } from "pixi.js";
import type { ObjectId, Scene } from "../types";
import { lit } from "./art";
import {
  drawPieces,
  type CounterPiece,
  type CratePiece,
  type FridgePiece,
  type IslandPiece,
  type Piece,
  type SignPiece,
  type TablePiece,
} from "./kitchen";
import { project } from "./projection";

/** The family restaurant with its roof off: flat room below depth-sorted props. */
export function drawShop(scene: Scene): Container {
  // The pictures are painted for this one layout.
  if (scene.id !== "shop") throw new Error(`No shop art for scene ${scene.id}`);
  for (const id of ["exit", "fridge"] as const) requireSite(scene, id);
  const terrain = lit("shop-room");
  terrain.label = "terrain";
  const shop = new Container({ label: "shop" });
  shop.addChild(terrain, drawProps());
  return shop;
}

/** Shows the fridge with its doors open or shut. Shut when drawn. */
export function setFridgeOpen(shop: Container, open: boolean): void {
  prop<FridgePiece>(shop, "fridge").setOpen(open);
}

/** Shows boxes on the pallet, or the bare pallet. Bare when drawn. */
export function setCrateFull(shop: Container, full: boolean): void {
  prop<CratePiece>(shop, "crate").setFull(full);
}

export type TableState = "bare" | "laid" | "dirty";

/** Shows the table bare, laid for a meal or left dirty. Bare when drawn. */
export function setTable(shop: Container, state: TableState): void {
  prop<TablePiece>(shop, "table").setState(state);
}

/** Shows portion trays on the island, or its clear top. Clear when drawn. */
export function setTrays(shop: Container, any: boolean): void {
  prop<IslandPiece>(shop, "island").setTrays(any);
}

export type StoveState = Readonly<{ broth: boolean; pots: 0 | 1 | 2 }>;

/** Shows the broth in the stockpot and hotpots on the stove. Neither when drawn. */
export function setStove(shop: Container, state: StoveState): void {
  prop<CounterPiece>(shop, "counter").setStove(state);
}

/** Turns the sign by the door. Closed when drawn. */
export function setSignOpen(shop: Container, open: boolean): void {
  prop<SignPiece>(shop, "sign").setOpen(open);
}

/** Moves the steam on. Stands still with reduced motion. */
export function tickShop(shop: Container, seconds: number): void {
  if (globalThis.window?.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  prop<CounterPiece>(shop, "counter").tick(seconds);
}

/** One of the room's standing pieces, by its id. */
function prop<T extends Piece>(shop: Container, id: string): T {
  return shop.getChildByLabel("props")!.getChildByLabel(id) as T;
}

function requireSite(scene: Scene, id: ObjectId): void {
  if (!scene.sites.some((site) => site.id === id)) {
    throw new Error(`Scene ${scene.id} has no ${id} site`);
  }
}

function drawProps(): Container {
  const props = new Container({ label: "props", sortableChildren: true });
  // Draw order is projected foot y. Adding in (y, id) order settles ties.
  drawPieces()
    .map((prop) => ({ ...prop, at: project(prop.foot) }))
    .sort((a, b) => a.at.y - b.at.y || a.id.localeCompare(b.id))
    .forEach(({ id, art, at }) => {
      art.label = id;
      // Pivoting on the foot leaves the art where it was painted, foot readable.
      art.pivot.set(at.x, at.y);
      art.position.set(at.x, at.y);
      art.zIndex = at.y;
      props.addChild(art);
    });
  return props;
}
