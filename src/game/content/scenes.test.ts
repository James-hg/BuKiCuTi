import { describe, expect, it } from "vitest";
import type { Cell } from "../types";
import { street } from "./scenes";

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
