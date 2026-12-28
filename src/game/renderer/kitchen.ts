import { Container, Polygon } from "pixi.js";
import type { Point } from "../types";
import { lit, type ArtName } from "./art";
import { raised } from "./ink";

/** Art that knows which points it covers, in projected px. */
export type Piece = Container & { containsPoint(point: Point): boolean };
/** The fridge's two pictures, one of them showing. */
export type FridgePiece = Piece & { setOpen(open: boolean): void };
/** The delivery corner's two pictures, one of them showing. */
export type CratePiece = Piece & { setFull(full: boolean): void };
/** A raised thing and the world point where it meets the ground. */
export type Prop = { id: string; foot: Point; art: Piece };

/**
 * The exit door as painted: along its cell and out to its front in tiles, height
 * in px. The door's hit area uses the same, and tools/art/shop.js paints to it.
 */
export const EXIT_FRAME = { from: 0.25, to: 0.95, front: 0.96, height: 72 } as const;

/** A box on the floor plan, in tiles, from `base` px (else the floor) up to `height` px. */
export type Bulk = Readonly<{
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  base?: number;
  height: number;
}>;

/** The bare deck the deliveries stand on. */
const PALLET: Bulk = { x0: 4.08, x1: 4.92, y0: 7.08, y1: 7.92, height: 10 };
/** One carton on the deck, `height` px at its top. */
const carton = (x0: number, x1: number, y0: number, y1: number, height: number, base = 10): Bulk =>
  ({ x0, x1, y0, y1, base, height });

/**
 * Every standing piece of the room, painted by tools/art/shop.js. All that a
 * piece paints is inside its box, or inside one of its boxes.
 */
export const PIECES = {
  "shop-counter": { x0: 3, x1: 8, y0: 0, y1: 2, height: 58 },
  fridge: { x0: 8, x1: 9, y0: 0, y1: 2, height: 80 },
  // Its doors swing out over the cell in front.
  "fridge-open": { x0: 7.94, x1: 9.06, y0: 0, y1: 2.4, height: 80 },
  "shop-table": { x0: 1, x1: 3, y0: 2, y1: 4, height: 40 },
  // The table's west stool. A guest sits between it and the table.
  "shop-stool": { x0: 1.02, x1: 1.4, y0: 2.81, y1: 3.19, height: 20 },
  "shop-island": { x0: 4, x1: 6, y0: 3, y1: 5, height: 40 },
  "shop-exit": { x0: 2.25, x1: 2.95, y0: 7.9, y1: 8, height: EXIT_FRAME.height },
  "shop-desk": [
    { x0: 0.08, x1: 0.71, y0: 5.06, y1: 5.94, height: 38 },
    // The telephone standing on it.
    { x0: 0.19, x1: 0.46, y0: 5.11, y1: 5.43, base: 36, height: 45 },
  ],
  "shop-pallet": PALLET,
  "shop-boxes": [
    PALLET,
    // Each a hair wider than its carton, to hold the tape on it.
    carton(4.123, 4.527, 7.125, 7.535, 30.5),
    carton(4.544, 4.877, 7.115, 7.475, 26.5),
    carton(4.134, 4.457, 7.565, 7.865, 24),
    carton(4.464, 4.887, 7.495, 7.875, 32),
    carton(4.494, 4.827, 7.525, 7.835, 49, 31),
  ],
  "shop-bin": [
    { x0: 9.23, x1: 9.77, y0: 4.25, y1: 4.75, height: 45 },
    // Its pedal.
    { x0: 9.4, x1: 9.6, y0: 4.72, y1: 4.8, height: 3 },
  ],
} as const satisfies Partial<Record<ArtName, Bulk | readonly Bulk[]>>;

/**
 * Every standing piece with the point it sorts at. Each foot falls between the
 * open cells behind its piece and those in front.
 */
export function drawPieces(): Prop[] {
  return [
    { id: "counter", foot: { x: 3.5, y: 1 }, art: piece("shop-counter") },
    { id: "fridge", foot: { x: 8.5, y: 1 }, art: drawFridge() },
    // Just behind the seat, so whoever sits there is drawn over it.
    { id: "stool", foot: { x: 1.16, y: 2.94 }, art: piece("shop-stool") },
    { id: "table", foot: { x: 2, y: 3 }, art: piece("shop-table") },
    { id: "island", foot: { x: 5, y: 4 }, art: piece("shop-island") },
    { id: "exit", foot: { x: 2.6, y: 7.96 }, art: piece("shop-exit") },
    { id: "desk", foot: { x: 0.5, y: 5.5 }, art: piece("shop-desk") },
    { id: "crate", foot: { x: 4.5, y: 7.5 }, art: drawCrate() },
    { id: "bin", foot: { x: 9.5, y: 4.5 }, art: piece("shop-bin") },
  ];
}

function piece(name: keyof typeof PIECES): Piece {
  const covers = hitShape(PIECES[name]);
  // Sprites would report a hit anywhere on their rectangle.
  return Object.assign(lit(name), { containsPoint: covers });
}

/** Whether a point, in projected px, is on the screen outline of any of the boxes. */
export function hitShape(bulks: Bulk | readonly Bulk[]): (px: Point) => boolean {
  const outlines = [bulks].flat().map((bulk) => new Polygon(corners(bulk)));
  return ({ x, y }) => outlines.some((outline) => outline.contains(x, y));
}

/** The outline on screen of an upright box: round the bottom, then over the top. */
export function corners({ x0, x1, y0, y1, base = 0, height }: Bulk): Point[] {
  return [
    raised(x0, y1, base),
    raised(x1, y1, base),
    raised(x1, y0, base),
    raised(x1, y0, height),
    raised(x0, y0, height),
    raised(x0, y1, height),
  ];
}

/** The pallet bare, or with its boxes. Each picture holds the whole pallet. */
function drawCrate(): CratePiece {
  const bare = piece("shop-pallet");
  const full = piece("shop-boxes");
  full.visible = false;
  const art = new Container();
  art.addChild(bare, full);
  return Object.assign(art, {
    containsPoint: (point: Point) => (full.visible ? full : bare).containsPoint(point),
    setFull(next: boolean) {
      full.visible = next;
      bare.visible = !next;
    },
  });
}

function drawFridge(): FridgePiece {
  const shut = piece("fridge");
  const open = piece("fridge-open");
  open.visible = false;
  const art = new Container();
  art.addChild(shut, open);
  return Object.assign(art, {
    containsPoint: (point: Point) => (open.visible ? open : shut).containsPoint(point),
    setOpen(next: boolean) {
      open.visible = next;
      shut.visible = !next;
    },
  });
}
