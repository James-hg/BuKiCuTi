import table from "../../../public/art/sprites.json";
import { shopSpots } from "../content/scenes";
import type { Point, Site } from "../types";
import { cellCenter } from "../world/grid";
import type { Box } from "./camera";
import type { DoorFrame } from "./door";
import { corners, hitShape, PIECES, type Bulk } from "./kitchen";
import { project } from "./projection";

export type SpotArt = Readonly<{
  /** Its outline and flash, on the south face. */
  frame: DoorFrame;
  /** Whether a tap, in projected px, landed on the painted shape. */
  isHit(px: Point): boolean;
  /** What the camera keeps clear of a panel, feet included. */
  view: Box;
}>;

/** The shopkeeper as painted round their feet, in projected px. */
const [ACTOR_LEFT, ACTOR_TOP, ACTOR_WIDTH] = table.sprites.actor.crop;

/** The box round a spot's piece and whoever stands at it. */
function viewOf({ approach }: Site, bulks: readonly Bulk[]): Box {
  const feet = project(cellCenter(approach));
  const points = [
    ...bulks.flatMap(corners),
    { x: feet.x + ACTOR_LEFT, y: feet.y + ACTOR_TOP },
    { x: feet.x + ACTOR_LEFT + ACTOR_WIDTH, y: feet.y },
  ];
  const xs = points.map(({ x }) => x);
  const ys = points.map(({ y }) => y);
  return Object.freeze({
    left: Math.min(...xs),
    top: Math.min(...ys),
    right: Math.max(...xs),
    bottom: Math.max(...ys),
  });
}

function spot(site: Site, frame: DoorFrame, shape: Bulk | readonly Bulk[]): SpotArt {
  return Object.freeze({
    frame: Object.freeze(frame),
    isHit: hitShape(shape),
    view: viewOf(site, [shape].flat()),
  });
}

/**
 * How each new spot is outlined, tapped and kept in view. The frames are the
 * south faces tools/art/shop.js paints, measured from the spot's cell.
 */
export const SPOT_ART: Readonly<Record<"orders" | "crate" | "bin", SpotArt>> = Object.freeze({
  orders: spot(shopSpots.orders, { from: 0.08, to: 0.71, front: 0.94, height: 36 }, PIECES["shop-desk"]),
  // The pallet's own face, so the outline fits with boxes or without. The boxes'
  // shape holds the pallet too, and takes taps whether they are there or not.
  crate: spot(shopSpots.crate, { from: 0.08, to: 0.92, front: 0.92, height: 10 }, PIECES["shop-boxes"]),
  bin: spot(shopSpots.bin, { from: 0.25, to: 0.75, front: 0.73, height: 42 }, PIECES["shop-bin"]),
});
