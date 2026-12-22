import { describe, expect, it } from "vitest";
import type { Actor, Cell } from "../types";
import { advance } from "./motion";

/** Frozen all the way down, so any mutation throws. */
function actor(x: number, y: number, ...route: Cell[]): Actor {
  return Object.freeze({
    position: Object.freeze({ x, y }),
    route: Object.freeze(route.map((cell) => Object.freeze(cell))),
  });
}

function run(start: Actor, frames: number, seconds: number, speed: number) {
  let current = start;
  for (let i = 0; i < frames; i++) current = advance(current, seconds, speed);
  return current;
}

describe.each([30, 60])("one second at 3 tiles/s and %i FPS", (fps) => {
  it.each([
    ["cell by cell", [{ x: 8, y: 9 }, { x: 8, y: 8 }, { x: 8, y: 7 }]],
    ["as one long segment", [{ x: 8, y: 7 }]],
  ])("walks from (8,10) to (8,7) %s", (_, route) => {
    const start = actor(8.5, 10.5, ...route);
    expect(run(start, fps, 1 / fps, 3)).toEqual({
      position: { x: 8.5, y: 7.5 },
      route: [],
    });

    const oneFrameEarly = run(start, fps - 1, 1 / fps, 3);
    expect(oneFrameEarly.route).toEqual([{ x: 8, y: 7 }]);
    expect(oneFrameEarly.position.y).toBeCloseTo(7.5 + 3 / fps);
  });
});

describe("advance", () => {
  const corner = () => actor(0.5, 0.5, { x: 1, y: 0 }, { x: 1, y: 1 });

  it("turns inside one step, carrying the leftover distance", () => {
    expect(advance(corner(), 1.5, 1)).toEqual({
      position: { x: 1.5, y: 1 },
      route: [{ x: 1, y: 1 }],
    });
  });

  it("drops a cell it reaches exactly and stops on its center", () => {
    expect(advance(corner(), 1, 1)).toEqual({
      position: { x: 1.5, y: 0.5 },
      route: [{ x: 1, y: 1 }],
    });
  });

  it.each([1e9, Number.MAX_VALUE])(
    "does not overshoot a step of %s seconds",
    (seconds) => {
      expect(advance(corner(), seconds, 3)).toEqual({
        position: { x: 1.5, y: 1.5 },
        route: [],
      });
    },
  );

  it("heads for the next center from between cells", () => {
    const next = advance(actor(0.75, 0.5, { x: 0, y: 0 }), 0.1, 1);
    expect(next.position.x).toBeCloseTo(0.65);
    expect(next.route).toEqual([{ x: 0, y: 0 }]);
  });

  it("returns the same actor when the route is empty", () => {
    const idle = actor(0.5, 0.5);
    expect(advance(idle, 1, 3)).toBe(idle);
  });

  it.each([0, -1, NaN, Infinity, -Infinity])(
    "returns the same actor for %s seconds or speed",
    (value) => {
      const walking = corner();
      expect(advance(walking, value, 3)).toBe(walking);
      expect(advance(walking, 1, value)).toBe(walking);
    },
  );

  it("is repeatable and leaves its input alone", () => {
    const start = corner();
    expect(advance(start, 0.3, 3)).toEqual(advance(start, 0.3, 3));
    expect(start).toEqual(corner());
  });
});
