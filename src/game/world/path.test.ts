import { describe, expect, it } from "vitest";
import { street } from "../content/scenes";
import type { Cell, Scene } from "../types";
import { findPath, isWalkable } from "./path";

const at = (x: number, y: number): Cell => Object.freeze({ x, y });

/** The street's rules written out again, independently of the fixture. */
const isStreetGround = ({ x, y }: Cell) =>
  x >= 0 &&
  x < 16 &&
  y >= 2 &&
  y < 12 &&
  !(x >= 5 && x <= 10 && y >= 3 && y <= 6);

function scene(width: number, height: number, blocked: Cell[] = []): Scene {
  return {
    id: "shop",
    size: { width, height },
    spawn: at(0, 0),
    blocked,
    sites: [],
  };
}

const unusable: [string, Cell][] = [
  ["water", at(8, 0)],
  ["the water's edge row", at(3, 1)],
  ["the door cell", at(8, 6)],
  ["inside the building", at(7, 4)],
  ["west of the scene", at(-1, 5)],
  ["north of the scene", at(5, -1)],
  ["east of the scene", at(16, 5)],
  ["south of the scene", at(5, 12)],
  ["a fractional cell", at(8.5, 7)],
  ["not a number", at(NaN, 7)],
];

describe("isWalkable", () => {
  it("agrees with the street rules on every cell", () => {
    for (let x = -1; x <= 16; x++) {
      for (let y = -1; y <= 12; y++) {
        expect([x, y, isWalkable(street, at(x, y))]).toEqual([
          x,
          y,
          isStreetGround(at(x, y)),
        ]);
      }
    }
  });

  it.each(unusable)("is false for %s", (_, cell) => {
    expect(isWalkable(street, cell)).toBe(false);
  });
});

describe("findPath on the street", () => {
  it("goes round the east side from (8,7) to (8,2) in 11 steps", () => {
    const start = at(8, 7);
    const route = findPath(street, start, at(8, 2))!;

    expect(route).toHaveLength(11);
    expect(route).toEqual([
      at(9, 7),
      at(10, 7),
      at(11, 7),
      at(11, 6),
      at(11, 5),
      at(11, 4),
      at(11, 3),
      at(11, 2),
      at(10, 2),
      at(9, 2),
      at(8, 2),
    ]);
    let previous = start;
    for (const cell of route) {
      const stride =
        Math.abs(cell.x - previous.x) + Math.abs(cell.y - previous.y);
      expect(stride).toBe(1);
      expect(isStreetGround(cell)).toBe(true);
      previous = cell;
    }
  });

  it("is empty when already there", () => {
    expect(findPath(street, at(8, 7), at(8, 7))).toEqual([]);
  });

  it.each(unusable)("is null when either end is %s", (_, cell) => {
    expect(findPath(street, at(8, 7), cell)).toBeNull();
    expect(findPath(street, cell, at(8, 7))).toBeNull();
    expect(findPath(street, cell, cell)).toBeNull();
  });

  it("gives the same route every time", () => {
    const first = findPath(street, street.spawn, at(2, 2));
    expect(first).not.toBeNull();
    expect(findPath(street, street.spawn, at(2, 2))).toEqual(first);
  });
});

describe("findPath on small scenes", () => {
  it("is null for a goal that is sealed off, in either direction", () => {
    const sealed = scene(5, 5, [at(2, 1), at(3, 2), at(2, 3), at(1, 2)]);
    expect(isWalkable(sealed, at(2, 2))).toBe(true);
    expect(findPath(sealed, at(0, 0), at(2, 2))).toBeNull();
    expect(findPath(sealed, at(2, 2), at(0, 0))).toBeNull();
    expect(findPath(sealed, at(2, 2), at(2, 2))).toEqual([]);
  });

  it("does not slip diagonally between two blocked corners", () => {
    const corners = scene(2, 2, [at(1, 0), at(0, 1)]);
    expect(findPath(corners, at(0, 0), at(1, 1))).toBeNull();
  });

  it.each([
    ["north before east", at(0, 1), at(1, 0), [at(0, 0), at(1, 0)]],
    ["east before south", at(0, 0), at(1, 1), [at(1, 0), at(1, 1)]],
    ["south before west", at(1, 0), at(0, 1), [at(1, 1), at(0, 1)]],
  ])("breaks ties %s", (_, start, goal, expected) => {
    expect(findPath(scene(3, 3), start, goal)).toEqual(expected);
  });
});
