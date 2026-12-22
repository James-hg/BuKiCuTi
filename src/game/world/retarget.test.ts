import { describe, expect, it } from "vitest";
import { street } from "../content/scenes";
import type { Actor, Cell, Scene } from "../types";
import { toCell } from "./grid";
import { advance } from "./motion";
import { isWalkable } from "./path";
import { retarget } from "./retarget";

const at = (x: number, y: number): Cell => Object.freeze({ x, y });

/** Frozen all the way down, so any mutation throws. */
function actor(x: number, y: number, ...route: Cell[]): Actor {
  return Object.freeze({
    position: Object.freeze({ x, y }),
    route: Object.freeze(route),
  });
}

/** Walking west from (11,7) to (10,7), `share` of the way through the step. */
const westward = (share: number) => actor(11.5 - share, 7.5, at(10, 7));

/** North up the east side of the building, which the step west leads away from. */
const eastSide = [at(11, 7), at(11, 6), at(11, 5), at(11, 4), at(11, 3)];

/** Every point of a legal walk lies on a line joining walkable cell centers. */
function expectOnCenterLines({ position }: Actor) {
  const offset = (value: number) => Math.abs(value - Math.floor(value) - 0.5);
  expect(Math.min(offset(position.x), offset(position.y))).toBeLessThan(1e-9);
  expect(isWalkable(street, toCell(position))).toBe(true);
}

const unusable: [string, Cell][] = [
  ["water", at(8, 0)],
  ["the door cell", at(8, 6)],
  ["inside the building", at(7, 4)],
  ["outside the scene", at(16, 5)],
  ["a fractional cell", at(8.5, 7)],
  ["not a number", at(NaN, 7)],
];

describe("retarget from a cell center", () => {
  it("plans from the cell it stands on, without moving", () => {
    const idle = actor(8.5, 7.5);
    const next = retarget(street, idle, at(10, 8))!;

    expect(next).toEqual({
      position: { x: 8.5, y: 7.5 },
      route: [at(9, 7), at(10, 7), at(10, 8)],
    });
    expect(idle).toEqual(actor(8.5, 7.5));
  });

  it("drops the old route at a waypoint and can turn straight back", () => {
    const walking = actor(8.5, 7.5, at(9, 7), at(10, 7), at(11, 7));
    const arrived = advance(walking, 1, 1);
    expect(arrived.position).toEqual({ x: 9.5, y: 7.5 });

    expect(retarget(street, arrived, at(8, 7))!.route).toEqual([at(8, 7)]);
  });

  it("stops when the goal is the cell it stands on", () => {
    const walking = actor(8.5, 7.5, at(9, 7));
    expect(retarget(street, walking, at(8, 7))!.route).toEqual([]);
  });
});

describe("retarget between cell centers", () => {
  it.each([0.25, 0.5, 0.75])(
    "finishes the step from %s of the way, then turns the corner",
    (share) => {
      const walking = westward(share);
      const next = retarget(street, walking, at(11, 3))!;

      expect(next.position).toEqual(walking.position);
      expect(next.route).toEqual([at(10, 7), ...eastSide]);
      expect(walking).toEqual(westward(share));
    },
  );

  it("lists the current endpoint once when it is the goal", () => {
    const next = retarget(street, westward(0.5), at(10, 7))!;
    expect(next.route).toEqual([at(10, 7)]);
  });

  it("returns to the cell it left by way of the endpoint", () => {
    const next = retarget(street, westward(0.5), at(11, 7))!;
    expect(next.route).toEqual([at(10, 7), at(11, 7)]);
  });

  it("does not cut the corner of the building", () => {
    const north = actor(4.5, 7.25, at(4, 6));
    let current = retarget(street, north, at(7, 7))!;
    expect(current.route).toEqual([
      at(4, 6),
      at(4, 7),
      at(5, 7),
      at(6, 7),
      at(7, 7),
    ]);

    // An uneven step length, so that turns happen part way through a frame.
    for (let i = 0; i < 100 && current.route.length; i++) {
      current = advance(current, 0.13, 3);
      expectOnCenterLines(current);
    }
    expect(current).toEqual({ position: { x: 7.5, y: 7.5 }, route: [] });
  });

  it("adds no waypoints when clicked again", () => {
    const once = retarget(street, westward(0.5), at(11, 3))!;
    const twice = retarget(street, once, at(11, 3))!;
    const elsewhere = retarget(street, twice, at(2, 8))!;

    expect(twice).toEqual(once);
    expect(retarget(street, elsewhere, at(11, 3))).toEqual(once);
  });
});

describe("retarget rejects", () => {
  it.each(unusable)("a goal that is %s", (_, goal) => {
    const idle = actor(8.5, 7.5);
    const walking = westward(0.5);

    expect(retarget(street, idle, goal)).toBeNull();
    expect(retarget(street, walking, goal)).toBeNull();
    expect(walking).toEqual(westward(0.5));
  });

  it("a goal that is sealed off", () => {
    const sealed: Scene = {
      id: "shop",
      size: { width: 5, height: 5 },
      spawn: at(0, 0),
      blocked: [at(2, 1), at(3, 2), at(2, 3), at(1, 2)],
      sites: [],
    };

    expect(retarget(sealed, actor(0.5, 0.5), at(2, 2))).toBeNull();
    expect(retarget(sealed, actor(0.75, 0.5, at(1, 0)), at(2, 2))).toBeNull();
  });

  it("an actor between centers with no step to finish", () => {
    expect(retarget(street, actor(8.75, 7.5), at(10, 7))).toBeNull();
  });
});

describe.each([30, 60])("walking a new route at %i FPS", (fps) => {
  it("arrives on the expected frame and stays on legal ground", () => {
    // Set off west, turn back half way through the step.
    let current = actor(11.5, 7.5, at(10, 7));
    for (let i = 0; i < fps / 6; i++) current = advance(current, 1 / fps, 3);
    expect(current.position.x).toBeCloseTo(11);
    current = retarget(street, current, at(11, 3))!;

    // Half a tile to (10,7), one back to (11,7), four north: 5.5 tiles.
    const frames = (5.5 / 3) * fps;
    for (let i = 1; i < frames; i++) {
      current = advance(current, 1 / fps, 3);
      expectOnCenterLines(current);
    }
    expect(current.route).toEqual([at(11, 3)]);

    current = advance(current, 1 / fps, 3);
    expect(current).toEqual({ position: { x: 11.5, y: 3.5 }, route: [] });
  });
});
