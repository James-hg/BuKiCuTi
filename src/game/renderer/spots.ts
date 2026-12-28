import { Container } from "pixi.js";
import table from "../../../public/art/sprites.json";
import { shopSpots } from "../content/scenes";
import type { Point, Site } from "../types";
import { cellCenter } from "../world/grid";
import type { Box } from "./camera";
import { createGlow, type DoorGlow } from "./door";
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

/** `seen` is what the view holds, if that is more than what takes the tap. */
function spot(
  site: Site,
  outline: readonly Point[],
  shape: Bulk | readonly Bulk[],
  seen = shape,
): SpotArt {
  return Object.freeze({
    outline: Object.freeze(outline.map((point) => Object.freeze(point))),
    isHit: hitShape(shape),
    view: viewOf(site, [seen].flat()),
  });
}

/** The outer edge round some points: their convex hull. */
function hull(points: readonly Point[]): Point[] {
  const turn = (a: Point, b: Point, c: Point) =>
    (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  const across = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  /** One side of the edge, without its last point, which starts the other. */
  const side = (from: readonly Point[]) => {
    const edge: Point[] = [];
    for (const point of from) {
      while (edge.length > 1 && turn(edge.at(-2)!, edge.at(-1)!, point) <= 0) edge.pop();
      edge.push(point);
    }
    return edge.slice(0, -1);
  };
  return [...side(across), ...side([...across].reverse())];
}

/**
 * How each new spot is outlined, tapped and kept in view. The delivery corner is
 * the bare pallet here: with boxes it is `FULL_CRATE`.
 */
export const SPOT_ART: Readonly<Record<"orders" | "crate" | "bin", SpotArt>> = Object.freeze({
  // Without the telephone.
  orders: spot(shopSpots.orders, corners(PIECES["shop-desk"][0]), PIECES["shop-desk"]),
  // The view holds the boxes too, so it does not change when they come.
  crate: spot(
    shopSpots.crate,
    corners(PIECES["shop-pallet"]),
    PIECES["shop-pallet"],
    PIECES["shop-boxes"],
  ),
  // Without the pedal.
  bin: spot(shopSpots.bin, corners(PIECES["shop-bin"][0]), PIECES["shop-bin"]),
});

/** The delivery corner with its boxes: outlined round the pallet and all of them. */
export const FULL_CRATE: SpotArt = spot(
  shopSpots.crate,
  hull(PIECES["shop-boxes"].flatMap(corners)),
  PIECES["shop-boxes"],
);

export type CrateGlow = DoorGlow &
  Readonly<{
    /** Goes round the boxes, or the bare pallet. Changes at once, lit or not. */
    setFull(full: boolean): void;
  }>;

/** The delivery corner's glow, which follows what is showing. Bare when made. */
export function createCrateGlow(): CrateGlow {
  const bare = createGlow(SPOT_ART.crate.outline);
  const boxed = createGlow(FULL_CRATE.outline);
  const art = new Container({ label: "door-glow" });
  art.addChild(bare.art, boxed.art);
  // Both reach down to the same corner of the pallet.
  art.zIndex = bare.art.zIndex;
  let ready = false;
  let full = false;
  const show = () => {
    bare.setReady(ready && !full);
    boxed.setReady(ready && full);
  };
  return {
    art,
    setReady(next) {
      ready = next;
      show();
    },
    setFull(next) {
      full = next;
      show();
    },
    flash: () => (full ? boxed : bare).flash(),
    tick(seconds) {
      bare.tick(seconds);
      boxed.tick(seconds);
    },
  };
}
