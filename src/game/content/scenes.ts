import type { Cell, Scene, Site } from "../types";

/** An inclusive cell range. Art and collision share these. */
export type Footprint = Readonly<{ x0: number; x1: number; y0: number; y1: number }>;

export const streetWater: Footprint = Object.freeze({ x0: 0, x1: 15, y0: 0, y1: 1 });
export const streetRestaurant: Footprint = Object.freeze({ x0: 5, x1: 10, y0: 3, y1: 6 });
export const shopTable: Footprint = Object.freeze({ x0: 1, x1: 2, y0: 2, y1: 3 });
export const shopIsland: Footprint = Object.freeze({ x0: 4, x1: 5, y0: 3, y1: 4 });
/** Two cells deep, so nobody can walk behind the appliances. */
export const shopCounter: Footprint = Object.freeze({ x0: 3, x1: 8, y0: 0, y1: 1 });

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

/** The door's own cell. It is blocked, and left through from the spawn. */
const shopExit = cell(2, 7);

/** The spots in the shop besides its door and the fridge. */
export const shopSpots: Readonly<Record<"orders" | "crate" | "bin", Site>> = Object.freeze({
  /** The writing desk, against the left wall. */
  orders: Object.freeze({
    id: "orders" as const,
    cell: cell(0, 5),
    approach: cell(0, 6),
    label: "Order food",
  }),
  /** The delivery corner, by the door. */
  crate: Object.freeze({
    id: "crate" as const,
    cell: cell(4, 7),
    approach: cell(4, 6),
    label: "Check deliveries",
  }),
  bin: Object.freeze({
    id: "bin" as const,
    cell: cell(9, 4),
    approach: cell(8, 4),
    label: "Use bin",
  }),
});

/** The family restaurant, seen with its roof off. */
export const shop: Scene = Object.freeze({
  id: "shop",
  size: Object.freeze({ width: 10, height: 8 }),
  spawn: cell(2, 6),
  blocked: Object.freeze([
    ...cells(shopCounter),
    ...cells(shopTable),
    ...cells(shopIsland),
    shopExit,
    shopSpots.orders.cell,
    shopSpots.crate.cell,
    shopSpots.bin.cell,
  ]),
  sites: Object.freeze([
    Object.freeze({
      id: "exit" as const,
      cell: shopExit,
      approach: cell(2, 6),
      label: "Exit",
    }),
    Object.freeze({
      id: "fridge" as const,
      cell: cell(8, 1),
      approach: cell(8, 2),
      label: "Inspect fridge",
    }),
    shopSpots.orders,
    shopSpots.crate,
    shopSpots.bin,
  ]),
});
