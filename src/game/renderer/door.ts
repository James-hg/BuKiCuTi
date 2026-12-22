import { Container, Graphics, Polygon } from "pixi.js";
import type { Cell, Point } from "../types";
import { cellCenter } from "../world/grid";
import { BRASS, INK, PAPER, raised } from "./ink";
import { project } from "./projection";
import { DOOR_FRAME } from "./restaurant";

/** How long an activation lights the door. */
export const FLASH_SECONDS = 0.4;
/** Frame times summing this close to the end count as the end. */
const TOLERANCE = 1e-9;
const FLASH_STRENGTH = 0.8;

/** The door frame's corners in projected px, from the step up and round. */
export function doorOutline(door: Cell): Point[] {
  const { from, to, height } = DOOR_FRAME;
  const wall = door.y + 1;
  return [
    raised(door.x + from, wall),
    raised(door.x + to, wall),
    raised(door.x + to, wall, height),
    raised(door.x + from, wall, height),
  ];
}

const flat = (points: readonly Point[]) => points.flatMap(({ x, y }) => [x, y]);

/** Whether a tap at `px`, in projected px, landed on the painted door. */
export function isDoorHit(door: Cell, px: Point): boolean {
  return new Polygon(flat(doorOutline(door))).contains(px.x, px.y);
}

export type DoorGlow = Readonly<{
  /** Goes among the street's depth-sorted props. */
  art: Container;
  /** A steady brass outline while the door can be used. */
  setReady(ready: boolean): void;
  /** A bright fill that fades once. Restarts a flash already running. */
  flash(): void;
  tick(seconds: number): void;
}>;

export function createDoorGlow(door: Cell): DoorGlow {
  const shape = flat(doorOutline(door));
  // Brass between two ink edges, so it stands out from both brick and stone.
  const outline = new Graphics({ label: "outline", visible: false })
    .poly(shape)
    .stroke({ width: 6, color: INK })
    .poly(shape)
    .stroke({ width: 3, color: BRASS });
  const fill = new Graphics({ label: "flash", visible: false })
    .poly(shape)
    .fill({ color: PAPER, alpha: FLASH_STRENGTH });

  const art = new Container({ label: "door-glow" });
  art.addChild(fill, outline);
  // Just in front of the door's own wall piece, behind anyone on the mat.
  art.zIndex = project(cellCenter(door)).y + 1;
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
