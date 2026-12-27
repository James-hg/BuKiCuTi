import table from "../../../public/art/sprites.json";
import { shopSpots } from "../content/scenes";
import type { Point, Site } from "../types";
import { cellCenter } from "../world/grid";
import type { Box } from "./camera";
import { corners, hitShape, PIECES, type Bulk } from "./kitchen";
import { project } from "./projection";

export type SpotArt = Readonly<{
  /** Round the whole piece as it looks on screen, in projected px. */
  outline: readonly Point[];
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

/** `main` is the box to outline: the piece without what only sticks out of it. */
function spot(site: Site, main: Bulk, shape: Bulk | readonly Bulk[]): SpotArt {
  return Object.freeze({
    outline: Object.freeze(corners(main).map((point) => Object.freeze(point))),
    isHit: hitShape(shape),
    view: viewOf(site, [shape].flat()),
  });
}

/** How each new spot is outlined, tapped and kept in view. */
export const SPOT_ART: Readonly<Record<"orders" | "crate" | "bin", SpotArt>> = Object.freeze({
  // Without the telephone.
  orders: spot(shopSpots.orders, PIECES["shop-desk"][0], PIECES["shop-desk"]),
  // The bare pallet, so the outline fits with boxes or without. The boxes' shape
  // holds the pallet too, and takes taps whether they are there or not.
  crate: spot(shopSpots.crate, PIECES["shop-pallet"], PIECES["shop-boxes"]),
  // Without the pedal.
  bin: spot(shopSpots.bin, PIECES["shop-bin"][0], PIECES["shop-bin"]),
});
