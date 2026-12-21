import { describe, expect, it } from "vitest";
import { cellCenter, toCell } from "../world/grid";
import { project, unproject } from "./projection";

describe("project", () => {
  it("maps the origin to the origin", () => {
    expect(project({ x: 0, y: 0 })).toEqual({ x: 0, y: 0 });
  });

  it("maps (3,1) to (96,96)", () => {
    expect(project({ x: 3, y: 1 })).toEqual({ x: 96, y: 96 });
  });

  it("goes left of the origin when y exceeds x", () => {
    expect(project({ x: 1, y: 4 })).toEqual({ x: -144, y: 120 });
  });
});

describe("unproject", () => {
  it.each([
    { x: 0.25, y: 0.75 },
    { x: 8.5, y: 10.5 },
    { x: 13.37, y: 2.01 },
    { x: 0.1, y: 11.9 },
  ])("round-trips fractional point $x,$y", (point) => {
    const back = unproject(project(point));
    expect(back.x).toBeCloseTo(point.x, 10);
    expect(back.y).toBeCloseTo(point.y, 10);
  });

  it("picks the right cell from a negative projected x", () => {
    const px = project(cellCenter({ x: 1, y: 9 }));
    expect(px.x).toBeLessThan(0);
    expect(toCell(unproject(px))).toEqual({ x: 1, y: 9 });
  });

  it("lands exactly on every tile corner of the street", () => {
    for (let x = 0; x <= 16; x++) {
      for (let y = 0; y <= 12; y++) {
        expect(unproject(project({ x, y }))).toEqual({ x, y });
      }
    }
  });

  it("floors either side of a projected cell edge", () => {
    const edge = project({ x: 5, y: 3.5 });
    expect(toCell(unproject({ x: edge.x + 0.01, y: edge.y }))).toEqual({ x: 5, y: 3 });
    expect(toCell(unproject({ x: edge.x - 0.01, y: edge.y }))).toEqual({ x: 4, y: 3 });
  });
});
