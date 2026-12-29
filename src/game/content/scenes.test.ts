import { describe, expect, it } from "vitest";
import type { Cell } from "../types";
import { findPath, isWalkable } from "../world/path";
import { guestPlaces, serviceSpots, shop, shopCounter, shopIsland, shopSpots, shopTable, street } from "./scenes";

const key = ({ x, y }: Cell) => `${x},${y}`;
const blocked = new Set(street.blocked.map(key));

describe("street fixture", () => {
  it("is 16 by 12 with the shared spawn", () => {
    expect(street.id).toBe("street");
    expect(street.size).toEqual({ width: 16, height: 12 });
    expect(street.spawn).toEqual({ x: 8, y: 10 });
  });

  it("blocks exactly water rows 0-1 and the building x=5-10, y=3-6", () => {
    for (let x = 0; x < 16; x++) {
      for (let y = 0; y < 12; y++) {
        const water = y <= 1;
        const building = x >= 5 && x <= 10 && y >= 3 && y <= 6;
        expect([key({ x, y }), blocked.has(key({ x, y }))]).toEqual([
          key({ x, y }),
          water || building,
        ]);
      }
    }
    expect(street.blocked).toHaveLength(32 + 24);
  });

  it("has one blocked doorway entered from an open approach", () => {
    expect(street.sites).toEqual([
      { id: "entry", cell: { x: 8, y: 6 }, approach: { x: 8, y: 7 }, label: "Enter" },
    ]);
    expect(blocked.has("8,6")).toBe(true);
    expect(blocked.has("8,7")).toBe(false);
    expect(blocked.has(key(street.spawn))).toBe(false);
  });

  it("cannot be mutated at runtime", () => {
    expect(Object.isFrozen(street)).toBe(true);
    expect(Object.isFrozen(street.blocked)).toBe(true);
    expect(Object.isFrozen(street.sites[0].approach)).toBe(true);
  });
});

const shopBlocked = new Set(shop.blocked.map(key));
const shopOpen: Cell[] = [];
for (let x = 0; x < 10; x++) {
  for (let y = 0; y < 8; y++) {
    if (isWalkable(shop, { x, y })) shopOpen.push({ x, y });
  }
}

describe("shop fixture", () => {
  it("is 10 by 8 with its spawn", () => {
    expect(shop.id).toBe("shop");
    expect(shop.size).toEqual({ width: 10, height: 8 });
    expect(shop.spawn).toEqual({ x: 2, y: 6 });
  });

  it("shares its footprints with the art", () => {
    expect(shopTable).toEqual({ x0: 1, x1: 2, y0: 2, y1: 3 });
    expect(shopIsland).toEqual({ x0: 4, x1: 5, y0: 3, y1: 4 });
    expect(shopCounter).toEqual({ x0: 3, x1: 8, y0: 0, y1: 1 });
  });

  it("blocks exactly the table, island, back counter, exit, three spots, sign and waiting guests", () => {
    const within = (x: number, y: number) =>
      (x === 0 && y === 5) ||
      (x === 4 && y === 7) ||
      (x === 9 && y === 4) ||
      (x >= 1 && x <= 2 && y >= 2 && y <= 3) ||
      (x >= 4 && x <= 5 && y >= 3 && y <= 4) ||
      (x >= 3 && x <= 8 && y <= 1) ||
      (x <= 3 && y === 7);
    for (let x = 0; x < 10; x++) {
      for (let y = 0; y < 8; y++) {
        expect([x, y, shopBlocked.has(key({ x, y }))]).toEqual([x, y, within(x, y)]);
      }
    }
    expect(shop.blocked).toHaveLength(27);
    expect(shopBlocked.size).toBe(27);
    expect(shopOpen).toHaveLength(53);
  });

  it("lists the exit, the fridge and every spot in use", () => {
    expect(shop.sites).toEqual([
      { id: "exit", cell: { x: 2, y: 7 }, approach: { x: 2, y: 6 }, label: "Exit" },
      { id: "fridge", cell: { x: 8, y: 1 }, approach: { x: 8, y: 2 }, label: "Inspect fridge" },
      { id: "orders", cell: { x: 0, y: 5 }, approach: { x: 0, y: 6 }, label: "Order food" },
      { id: "crate", cell: { x: 4, y: 7 }, approach: { x: 4, y: 6 }, label: "Check deliveries" },
      { id: "bin", cell: { x: 9, y: 4 }, approach: { x: 8, y: 4 }, label: "Use bin" },
      serviceSpots.guests,
      serviceSpots.table,
      serviceSpots.stove,
      serviceSpots.book,
      serviceSpots.sink,
      serviceSpots.island,
      serviceSpots.sign,
    ]);
  });

  it("blocks every site cell and leaves every approach open", () => {
    for (const site of shop.sites) {
      expect(isWalkable(shop, site.cell)).toBe(false);
      expect(isWalkable(shop, site.approach)).toBe(true);
    }
  });

  it("draws three spots, and offers each of them", () => {
    expect(shopSpots).toEqual({
      orders: { id: "orders", cell: { x: 0, y: 5 }, approach: { x: 0, y: 6 }, label: "Order food" },
      crate: { id: "crate", cell: { x: 4, y: 7 }, approach: { x: 4, y: 6 }, label: "Check deliveries" },
      bin: { id: "bin", cell: { x: 9, y: 4 }, approach: { x: 8, y: 4 }, label: "Use bin" },
    });
    expect(shop.sites.slice(2, 5)).toEqual(Object.values(shopSpots));
    expect(Object.values(shopSpots).every((spot) => shop.sites.includes(spot))).toBe(true);
  });

  it.each(Object.values(shopSpots))("stands $id on a blocked cell beside an open one it can walk to", ({ cell, approach }) => {
    expect(isWalkable(shop, cell)).toBe(false);
    expect(isWalkable(shop, approach)).toBe(true);
    expect(Math.abs(cell.x - approach.x) + Math.abs(cell.y - approach.y)).toBe(1);
    expect(findPath(shop, shop.spawn, approach)).not.toBeNull();
  });

  it.each(Object.values(serviceSpots))("keeps $id ready: a blocked cell beside an open one it can walk to", ({ cell, approach }) => {
    expect(isWalkable(shop, cell)).toBe(false);
    expect(isWalkable(shop, approach)).toBe(true);
    expect(Math.abs(cell.x - approach.x) + Math.abs(cell.y - approach.y)).toBe(1);
    expect(findPath(shop, shop.spawn, approach)).not.toBeNull();
  });

  it("gives every spot a place of its own to stand", () => {
    const spots = new Set([...shop.sites, ...Object.values(serviceSpots)]);
    const places = [...spots].map(({ approach }) => key(approach));
    expect(new Set(places).size).toBe(places.length);
  });

  it("seats a guest at the table, from an open cell beside it", () => {
    const { seat, besideSeat, waiting, door } = guestPlaces;
    expect(isWalkable(shop, besideSeat)).toBe(true);
    expect(Math.floor(seat.x)).toBe(besideSeat.x + 1);
    expect(shopBlocked.has(key({ x: Math.floor(seat.x), y: Math.floor(seat.y) }))).toBe(true);
    expect(waiting.map(key)).toEqual(["1,7", "0,7"]);
    expect(key(door)).toBe("2,7");
  });

  it("has a legal route from the spawn to the fridge", () => {
    const route = findPath(shop, shop.spawn, { x: 8, y: 2 })!;
    expect(route.at(-1)).toEqual({ x: 8, y: 2 });
    let previous = shop.spawn;
    for (const next of route) {
      expect(Math.abs(next.x - previous.x) + Math.abs(next.y - previous.y)).toBe(1);
      expect(isWalkable(shop, next)).toBe(true);
      previous = next;
    }
  });

  it("can reach every open cell from the spawn", () => {
    const cutOff = shopOpen.filter((goal) => !findPath(shop, shop.spawn, goal));
    expect(cutOff).toEqual([]);
  });

  it("cannot be mutated at runtime", () => {
    for (const part of [shop, shop.size, shop.blocked, shop.sites, shopTable, shopIsland, shopCounter]) {
      expect(Object.isFrozen(part)).toBe(true);
    }
    expect(shop.blocked.every((part) => Object.isFrozen(part))).toBe(true);
    for (const part of [shopSpots, serviceSpots, guestPlaces, ...Object.values(guestPlaces)]) {
      expect(Object.isFrozen(part)).toBe(true);
    }
    for (const site of [...shop.sites, ...Object.values(shopSpots), ...Object.values(serviceSpots)]) {
      expect([site, site.cell, site.approach].every((part) => Object.isFrozen(part))).toBe(true);
    }
  });
});
