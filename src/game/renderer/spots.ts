import { Container, Polygon } from "pixi.js";
import table from "../../../public/art/sprites.json";
import { serviceSpots, shop, shopSpots } from "../content/scenes";
import type { Point, Site } from "../types";
import { cellCenter } from "../world/grid";
import type { Box } from "./camera";
import { createGlow, isFridgeHit, type DoorGlow } from "./door";
import { raised } from "./ink";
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

/** `seen` is what the view holds. */
function spot(
  site: Site,
  outline: readonly Point[],
  isHit: (px: Point) => boolean,
  seen: Bulk | readonly Bulk[],
): SpotArt {
  return Object.freeze({
    outline: Object.freeze(outline.map((point) => Object.freeze(point))),
    isHit,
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

/** Whether a point, in projected px, is inside any of some outlines. */
function within(...outlines: (readonly Point[])[]): (px: Point) => boolean {
  const shapes = outlines.map((outline) => new Polygon(outline.flatMap(({ x, y }) => [x, y])));
  return ({ x, y }) => shapes.some((shape) => shape.contains(x, y));
}

/** Points round a circle on the floor plan, `height` px up. */
function ring(x: number, y: number, radius: number, height: number): Point[] {
  return Array.from({ length: 32 }, (_, i) => {
    const angle = (i / 32) * 2 * Math.PI;
    return raised(x + radius * Math.cos(angle), y + radius * Math.sin(angle), height);
  });
}

/** Round an upright cylinder, from `base` px up to `height` px. */
const drum = (x: number, y: number, radius: number, base: number, height: number) =>
  hull([...ring(x, y, radius, base), ...ring(x, y, radius, height)]);

/** Round the table's top, its pot, its foot and the four stools. */
const TABLE_OUTLINE = hull([
  ...ring(2, 3, 0.66, 26),
  ...ring(2, 3, 0.24, 36),
  ...ring(2, 3, 0.27, 0),
  ...[[2.79, 3], [2, 3.79], [1.21, 3], [2, 2.21]].flatMap(([x, y]) => [
    ...ring(x, y, 0.18, 0),
    ...ring(x, y, 0.18, 19),
  ]),
]);

/** The height of the counter's top, in px. */
const COUNTER_TOP = 29.4;

/**
 * A section of the counter from x0 to x1: the two faces of it that show, its top
 * and its front. Its ends are hidden by the sections beside it.
 */
function section(x0: number, x1: number): [top: Point[], front: Point[]] {
  const [back, edge] = [0.05, 1.95];
  return [
    [
      raised(x0, back, COUNTER_TOP),
      raised(x1, back, COUNTER_TOP),
      raised(x1, edge, COUNTER_TOP),
      raised(x0, edge, COUNTER_TOP),
    ],
    [
      raised(x0, edge),
      raised(x1, edge),
      raised(x1, edge, COUNTER_TOP),
      raised(x0, edge, COUNTER_TOP),
    ],
  ];
}

const [SINK_TOP, SINK_FRONT] = section(3, 4);
const TAP = drum(3.52, 0.45, 0.08, COUNTER_TOP, 46);
const [STOVE_TOP, STOVE_FRONT] = section(6, 8);
/** The stockpot and the two hotpots' rings. */
const POTS = [
  drum(6.5, 1.3, 0.29, COUNTER_TOP, 55),
  drum(7.1, 1.35, 0.22, COUNTER_TOP, 42),
  drum(6.5, 0.55, 0.22, COUNTER_TOP, 42),
];
/** The fridge is painted over the stove's east end, and takes those taps. */
const FRIDGE_CELL = shop.sites.find((site) => site.id === "fridge")!.cell;
const onStove = within(STOVE_TOP, STOVE_FRONT, ...POTS);
/*
 * The counter's spots are outlined along its top alone. An outline down its
 * front would be drawn across whoever stands there.
 */
const SINK_OUTLINE = hull([...SINK_TOP, ...TAP]);
const STOVE_OUTLINE = hull([...STOVE_TOP, ...POTS.flat()]);

const BOOK: Bulk = { x0: 5.12, x1: 5.52, y0: 1.18, y1: 1.72, base: 29, height: 34 };
/** The island's top, clear or with trays. */
const ISLAND: Bulk = { x0: 4.05, x1: 5.95, y0: 3.15, y1: 4.85, base: 25, height: 34 };
/** Its legs and shelf take the tap too. */
const ISLAND_BODY: Bulk = { x0: 4.05, x1: 5.95, y0: 3.15, y1: 4.85, height: 34 };

/**
 * A point on the board by the door, which faces the camera: `across` it and `out`
 * of its face in tiles, and `height` px up. As tools/art/shop.js paints it.
 */
function onSign(across: number, out: number, height: number): Point {
  const half = Math.SQRT1_2;
  return raised(3.5 + (across + out) * half, 7.5 + (out - across) * half, height);
}
/** Round the board and its legs, from `foot` px up. */
const signShape = (foot: number) =>
  hull(
    [-0.245, 0.245].flatMap((across) =>
      [-0.03, 0.04].flatMap((out) => [onSign(across, out, foot), onSign(across, out, 43)]),
    ),
  );
const SIGN_OUTLINE = signShape(0);
/** The tips of its feet are left out: a box on the pallet is painted over one. */
const SIGN_HIT = signShape(5);

const outlined = (bulks: readonly Bulk[]) => hull(bulks.flatMap(corners));

/**
 * How each new spot is outlined, tapped and kept in view. The delivery corner is
 * the bare pallet here: with boxes it is `FULL_CRATE`. Guests are tapped on the
 * guest themselves, with `isGuestHit`.
 */
export const SPOT_ART: Readonly<
  Record<"orders" | "crate" | "bin" | "table" | "stove" | "book" | "sink" | "island" | "sign", SpotArt>
> = Object.freeze({
  // Without the telephone.
  orders: spot(
    shopSpots.orders,
    corners(PIECES["shop-desk"][0]),
    hitShape(PIECES["shop-desk"][0]),
    PIECES["shop-desk"],
  ),
  // The view holds the boxes too, so it does not change when they come.
  crate: spot(
    shopSpots.crate,
    corners(PIECES["shop-pallet"]),
    hitShape(PIECES["shop-pallet"]),
    PIECES["shop-boxes"],
  ),
  // Without the pedal.
  bin: spot(
    shopSpots.bin,
    corners(PIECES["shop-bin"][0]),
    hitShape(PIECES["shop-bin"][0]),
    PIECES["shop-bin"],
  ),
  table: spot(serviceSpots.table, TABLE_OUTLINE, within(TABLE_OUTLINE), [
    PIECES["shop-table"],
    PIECES["shop-stool"],
  ]),
  stove: spot(
    serviceSpots.stove,
    STOVE_OUTLINE,
    (px) => onStove(px) && !isFridgeHit(FRIDGE_CELL, px),
    { x0: 6, x1: 8, y0: 0.05, y1: 1.95, height: 56 },
  ),
  book: spot(serviceSpots.book, corners(BOOK), hitShape(BOOK), BOOK),
  sink: spot(serviceSpots.sink, SINK_OUTLINE, within(SINK_TOP, SINK_FRONT, TAP), {
    x0: 3,
    x1: 4,
    y0: 0.05,
    y1: 1.95,
    height: 46,
  }),
  island: spot(serviceSpots.island, corners(ISLAND), hitShape(ISLAND_BODY), ISLAND_BODY),
  sign: spot(serviceSpots.sign, SIGN_OUTLINE, within(SIGN_HIT), PIECES["shop-sign-closed"]),
});

/** The delivery corner with its boxes: outlined round the pallet and all of them. */
export const FULL_CRATE: SpotArt = spot(
  shopSpots.crate,
  outlined(PIECES["shop-boxes"]),
  hitShape(PIECES["shop-boxes"]),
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
