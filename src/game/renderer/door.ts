import { Container, Graphics, Polygon } from "pixi.js";
import table from "../../../public/art/sprites.json";
import type { Cell, Point } from "../types";
import type { Box } from "./camera";
import { BRASS, INK, PAPER, raised } from "./ink";
import { project } from "./projection";
import { DOOR_FRAME } from "./restaurant";

/** How long an activation lights the door. */
export const FLASH_SECONDS = 0.4;
/** Frame times summing this close to the end count as the end. */
const TOLERANCE = 1e-9;
const FLASH_STRENGTH = 0.8;

/**
 * A painted door on its cell: from and to along it in tiles, height in px, and
 * how far south the painted face stands, its south edge unless given.
 */
export type DoorFrame = Readonly<{
  from: number;
  to: number;
  height: number;
  front?: number;
}>;

/** The door frame's corners in projected px, from the step up and round. */
export function doorOutline(
  door: Cell,
  { from, to, height, front = 1 }: DoorFrame = DOOR_FRAME,
): Point[] {
  const wall = door.y + front;
  return [
    raised(door.x + from, wall),
    raised(door.x + to, wall),
    raised(door.x + to, wall, height),
    raised(door.x + from, wall, height),
  ];
}

const flat = (points: readonly Point[]) => points.flatMap(({ x, y }) => [x, y]);

/** The middle of the painted door, in projected px. */
export function doorMiddle(door: Cell, frame?: DoorFrame): Point {
  const [start, , end] = doorOutline(door, frame);
  return { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
}

/** Whether a tap at `px`, in projected px, landed on the painted door. */
export function isDoorHit(door: Cell, px: Point, frame?: DoorFrame): boolean {
  return new Polygon(flat(doorOutline(door, frame))).contains(px.x, px.y);
}

/** The fridge's front, on its cell (8,1). The art is painted to these numbers. */
export const FRIDGE_FRAME = { from: 0.05, to: 0.95, front: 0.95, height: 80 } as const;
/** How far north of its cell the fridge reaches, in tiles. */
const FRIDGE_BACK = -0.3;
// Include both swung doors, even when the camera is tight against the panel.
const [left, top, width, height] = table.sprites["fridge-open"].crop;
export const FRIDGE_VIEW: Box = {
  left,
  top,
  right: left + width,
  bottom: Math.max(top + height, 276), // Keep the shopkeeper's feet in view.
};

/**
 * Whether a tap at `px`, in projected px, landed on the fridge: its front, east
 * side or top.
 */
export function isFridgeHit(cell: Cell, px: Point): boolean {
  const { from, to, front, height } = FRIDGE_FRAME;
  const [west, east] = [cell.x + from, cell.x + to];
  const [north, south] = [cell.y + FRIDGE_BACK, cell.y + front];
  // The three faces together: round the bottom, then back over the top.
  const outline = [
    raised(west, south),
    raised(east, south),
    raised(east, north),
    raised(east, north, height),
    raised(west, north, height),
    raised(west, south, height),
  ];
  return new Polygon(flat(outline)).contains(px.x, px.y);
}

export type DoorGlow = Readonly<{
  /** Goes among the scene's depth-sorted props. */
  art: Container;
  /** A steady brass outline while the door can be used. */
  setReady(ready: boolean): void;
  /** A bright fill that fades once. Restarts a flash already running. */
  flash(): void;
  tick(seconds: number): void;
}>;

export function createDoorGlow(
  door: Cell,
  frame: DoorFrame = DOOR_FRAME,
): DoorGlow {
  // Just in front of the door's own art. A door in a wall sorts with its wall
  // piece, at the cell's middle. One standing on its own sorts where it is painted.
  const { from, to, front = 0.5 } = frame;
  const depth = project({ x: door.x + (from + to) / 2, y: door.y + front }).y + 1;
  return createGlow(doorOutline(door, frame), depth);
}

/**
 * An outline and a flash round any shape, given in projected px. It sorts at
 * `depth` among the props: just over the shape's lowest point, unless told.
 */
export function createGlow(
  points: readonly Point[],
  depth = Math.max(...points.map(({ y }) => y)) + 1,
): DoorGlow {
  const shape = flat(points);
  // Brass between two ink edges, so it stands out from both brick and stone.
  const outline = new Graphics({ label: "outline", visible: false })
    .poly(shape, true)
    .stroke({ width: 6, color: INK })
    .poly(shape, true)
    .stroke({ width: 3, color: BRASS });
  const fill = new Graphics({ label: "flash", visible: false })
    .poly(shape)
    .fill({ color: PAPER, alpha: FLASH_STRENGTH });

  const art = new Container({ label: "door-glow" });
  art.addChild(fill, outline);
  art.zIndex = depth;
  let remaining = 0;

  return {
    art,
    setReady(ready) {
      outline.visible = ready;
    },
    flash() {
      remaining = FLASH_SECONDS;
      fill.alpha = 1;
      fill.visible = true;
    },
    tick(seconds) {
      if (!fill.visible || !Number.isFinite(seconds) || seconds <= 0) return;
      remaining -= seconds;
      if (remaining <= TOLERANCE) fill.visible = false;
      else fill.alpha = remaining / FLASH_SECONDS;
    },
  };
}
