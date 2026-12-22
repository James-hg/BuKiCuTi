import { describe, expect, it } from "vitest";
import { street } from "../content/scenes";
import type { Point } from "../types";
import { toCell } from "../world/grid";
import { isWalkable } from "../world/path";
import { createSession, type Session } from "./session";

const walk = (session: Session, x: number, y: number) =>
  session.dispatch({ type: "walk", goal: { x, y } });

/** Ticks `frames` frames at `fps`, returning the position after each one. */
function play(session: Session, frames: number, fps = 60): Point[] {
  return Array.from({ length: frames }, () => {
    session.tick(1 / fps);
    return session.actor.position;
  });
}

describe("createSession", () => {
  it("starts on the street, at rest in the middle of the spawn cell", () => {
    const session = createSession();
    expect(session.scene).toBe(street);
    expect(session.actor).toEqual({ position: { x: 8.5, y: 10.5 }, route: [] });
  });

  it("gives each game its own actor", () => {
    const first = createSession();
    walk(first, 8, 7);
    play(first, 60);
    expect(createSession().actor.position).toEqual({ x: 8.5, y: 10.5 });
  });

  it("stays put until told to walk", () => {
    const session = createSession();
    const start = session.actor;
    play(session, 60);
    expect(session.actor).toBe(start);
  });
});

describe.each([30, 60])("walking at %i FPS", (fps) => {
  it("covers (8,10) to (8,7) in one active second", () => {
    const session = createSession();
    walk(session, 8, 7);

    play(session, fps - 1, fps);
    expect(session.actor.route).toEqual([{ x: 8, y: 7 }]);
    expect(session.actor.position.y).toBeCloseTo(7.5 + 3 / fps);

    play(session, 1, fps);
    expect(session.actor).toEqual({ position: { x: 8.5, y: 7.5 }, route: [] });
  });
});

describe("a walk command", () => {
  it("follows open pavement round the restaurant", () => {
    const session = createSession();
    walk(session, 8, 2);
    // Three steps north, then eleven round the east side: under five seconds.
    const passed = play(session, 5 * 60);

    expect(passed.filter((at) => !isWalkable(street, toCell(at)))).toEqual([]);
    expect(session.actor).toEqual({ position: { x: 8.5, y: 2.5 }, route: [] });
  });

  it.each([
    ["the cell already occupied", 8, 10],
    ["water", 8, 0],
    ["the restaurant", 7, 4],
    ["the door", 8, 6],
    ["a cell outside the scene", 16, 5],
    ["a fractional cell", 8.5, 7],
  ])("does not move anyone for %s", (_, x, y) => {
    const session = createSession();
    const start = session.actor;
    walk(session, x, y);
    expect(session.actor).toBe(start);
    play(session, 30);
    expect(session.actor).toBe(start);
  });

  it("is ignored until the current walk ends", () => {
    const session = createSession();
    walk(session, 8, 7);
    play(session, 20);
    const midway = session.actor;

    walk(session, 2, 10);
    walk(session, 7, 4);
    expect(session.actor).toBe(midway);

    play(session, 40);
    expect(session.actor).toEqual({ position: { x: 8.5, y: 7.5 }, route: [] });
  });

  it("is taken again once at rest", () => {
    const session = createSession();
    walk(session, 8, 7);
    play(session, 60);
    walk(session, 10, 7);
    play(session, 40);
    expect(session.actor).toEqual({ position: { x: 10.5, y: 7.5 }, route: [] });
  });
});

describe("tick", () => {
  it.each([0, -1, NaN, Infinity])("ignores %s seconds", (seconds) => {
    const session = createSession();
    walk(session, 8, 7);
    const before = session.actor;
    session.tick(seconds);
    expect(session.actor).toBe(before);
  });

  it("leaves earlier readings of the actor unchanged", () => {
    const session = createSession();
    walk(session, 8, 7);
    const before = session.actor;
    play(session, 30);
    expect(before.position).toEqual({ x: 8.5, y: 10.5 });
    expect(before.route).toHaveLength(3);
  });
});
