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

/**
 * The spots of the first service. The game knows them before the shop offers
 * them: each joins `shop.sites` once it can be used.
 */
export const serviceSpots: Readonly<
  Record<"guests" | "table" | "stove" | "book" | "sink" | "island" | "sign", Site>
> = Object.freeze({
  /** Where guests wait, inside the door. */
  guests: spot("guests", cell(1, 7), cell(1, 6), "Talk to the guest"),
  table: spot("table", cell(2, 3), cell(3, 3), "See to the table"),
  stove: spot("stove", cell(6, 1), cell(6, 2), "Use stove"),
  /** Grandpa's handbook, lying on the counter by the stove. */
  book: spot("book", cell(5, 1), cell(5, 2), "Read the handbook"),
  sink: spot("sink", cell(3, 1), cell(3, 2), "Wash up"),
  island: spot("island", cell(5, 3), cell(6, 3), "Portion food"),
  /** The board by the door that opens and closes the shop. */
  sign: spot("sign", cell(3, 7), cell(3, 6), "Read the sign"),
});

/** Where guests are. They walk in and out by the door. */
export const guestPlaces = Object.freeze({
  /** The cell inside the door. */
  door: cell(2, 7),
  /** First in line, then second. */
  waiting: Object.freeze([cell(1, 7), cell(0, 7)]),
  /** The cell a guest sits down from. */
  besideSeat: cell(0, 3),
  /** The middle of the stool on the table's west side, facing the camera. */
  seat: Object.freeze({ x: 1.21, y: 3 }),
});

function spot(id: Site["id"], at: Cell, approach: Cell, label: string): Site {
  return Object.freeze({ id, cell: at, approach, label });
}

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
    serviceSpots.sign.cell,
    // Guests wait here, and nobody walks through them.
    ...guestPlaces.waiting,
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
    serviceSpots.stove,
    serviceSpots.book,
    serviceSpots.island,
  ]),
});
