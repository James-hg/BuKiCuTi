import { Container, Polygon } from "pixi.js";
import type { Point } from "../types";
import { lit, type ArtName } from "./art";
import { raised } from "./ink";

/** Art that knows which points it covers, in projected px. */
export type Piece = Container & { containsPoint(point: Point): boolean };
/** The fridge's two pictures, one of them showing. */
export type FridgePiece = Piece & { setOpen(open: boolean): void };
/** A raised thing and the world point where it meets the ground. */
export type Prop = { id: string; foot: Point; art: Piece };

/**
 * The exit door as painted: along its cell and out to its front in tiles, height
 * in px. The door's hit area uses the same, and tools/art/shop.js paints to it.
 */
export const EXIT_FRAME = { from: 0.25, to: 0.95, front: 0.96, height: 72 } as const;

/** A box on the floor plan that holds everything a piece paints, height in px. */
type Bulk = Readonly<{ x0: number; x1: number; y0: number; y1: number; height: number }>;

/** Every standing piece of the room, painted by tools/art/shop.js. */
export const PIECES = {
  "shop-counter": { x0: 3, x1: 8, y0: 0, y1: 2, height: 58 },
  fridge: { x0: 8, x1: 9, y0: 0, y1: 2, height: 80 },
  // Its doors swing out over the cell in front.
  "fridge-open": { x0: 7.94, x1: 9.06, y0: 0, y1: 2.4, height: 80 },
  "shop-table": { x0: 1, x1: 3, y0: 2, y1: 4, height: 40 },
  "shop-island": { x0: 4, x1: 6, y0: 3, y1: 5, height: 40 },
  "shop-exit": { x0: 2.25, x1: 2.95, y0: 7.9, y1: 8, height: EXIT_FRAME.height },
} as const satisfies Partial<Record<ArtName, Bulk>>;

/**
 * Every standing piece with the point it sorts at. Each foot falls between the
 * open cells behind its piece and those in front.
 */
export function drawPieces(): Prop[] {
  return [
    { id: "counter", foot: { x: 3.5, y: 1 }, art: piece("shop-counter") },
    { id: "fridge", foot: { x: 8.5, y: 1 }, art: drawFridge() },
    { id: "table", foot: { x: 2, y: 3 }, art: piece("shop-table") },
    { id: "island", foot: { x: 5, y: 4 }, art: piece("shop-island") },
    { id: "exit", foot: { x: 2.6, y: 7.96 }, art: piece("shop-exit") },
  ];
}

function piece(name: keyof typeof PIECES): Piece {
  const outline = silhouette(PIECES[name]);
  return Object.assign(lit(name), {
    // Sprites would report a hit anywhere on their rectangle.
    containsPoint: ({ x, y }: Point) => outline.contains(x, y),
  });
}

/** The outline on screen of an upright box. */
function silhouette({ x0, x1, y0, y1, height }: Bulk): Polygon {
  return new Polygon([
    raised(x0, y1),
    raised(x1, y1),
    raised(x1, y0),
    raised(x1, y0, height),
    raised(x0, y0, height),
    raised(x0, y1, height),
  ]);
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
