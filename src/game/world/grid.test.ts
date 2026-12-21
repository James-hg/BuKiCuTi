import { describe, expect, it } from "vitest";
import { cellCenter, toCell } from "./grid";

describe("cellCenter", () => {
  it("returns the middle of the cell", () => {
    expect(cellCenter({ x: 0, y: 0 })).toEqual({ x: 0.5, y: 0.5 });
    expect(cellCenter({ x: 8, y: 10 })).toEqual({ x: 8.5, y: 10.5 });
  });
});

describe("toCell", () => {
  it("floors both coordinates", () => {
    expect(toCell({ x: 3.7, y: 1.2 })).toEqual({ x: 3, y: 1 });
  });

  it("gives a shared edge to the cell that starts there", () => {
    expect(toCell({ x: 3, y: 1 })).toEqual({ x: 3, y: 1 });
    expect(toCell({ x: 2.999999, y: 0.999999 })).toEqual({ x: 2, y: 0 });
  });

  it("floors toward negative infinity outside the grid", () => {
    expect(toCell({ x: -0.1, y: -1 })).toEqual({ x: -1, y: -1 });
  });
});
