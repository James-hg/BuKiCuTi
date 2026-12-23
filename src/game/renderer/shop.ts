import { Container } from "pixi.js";
import type { ObjectId, Scene } from "../types";
import { lit } from "./art";
import { drawPieces, type CratePiece, type FridgePiece } from "./kitchen";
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
  const fridge = shop.getChildByLabel("props")!.getChildByLabel("fridge") as FridgePiece;
  fridge.setOpen(open);
}

/** Shows boxes on the pallet, or the bare pallet. Bare when drawn. */
export function setCrateFull(shop: Container, full: boolean): void {
  const crate = shop.getChildByLabel("props")!.getChildByLabel("crate") as CratePiece;
  crate.setFull(full);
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
