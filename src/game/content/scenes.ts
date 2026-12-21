import type { Cell, Scene } from "../types";

/** An inclusive cell range. Art and collision share these. */
export type Footprint = Readonly<{ x0: number; x1: number; y0: number; y1: number }>;

export const streetWater: Footprint = Object.freeze({ x0: 0, x1: 15, y0: 0, y1: 1 });
export const streetRestaurant: Footprint = Object.freeze({ x0: 5, x1: 10, y0: 3, y1: 6 });

function cell(x: number, y: number): Cell {
  return Object.freeze({ x, y });
}

function cells({ x0, x1, y0, y1 }: Footprint): Cell[] {
  const result: Cell[] = [];
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) result.push(cell(x, y));
  }
  return result;
}

/** The waterfront block outside the family restaurant. */
export const street: Scene = Object.freeze({
  id: "street",
  size: Object.freeze({ width: 16, height: 12 }),
  spawn: cell(8, 10),
  blocked: Object.freeze([...cells(streetWater), ...cells(streetRestaurant)]),
  sites: Object.freeze([
    Object.freeze({
      id: "entry" as const,
      cell: cell(8, 6),
      approach: cell(8, 7),
      label: "Enter",
    }),
  ]),
});
