import type { Cell, Point } from "../types";

export function cellCenter(cell: Cell): Point {
  return { x: cell.x + 0.5, y: cell.y + 0.5 };
}

/** The cell containing a world point. A shared edge belongs to the higher cell. */
export function toCell(point: Point): Cell {
  return { x: Math.floor(point.x), y: Math.floor(point.y) };
}
