import { describe, expect, it } from "vitest";
import { starterFridge } from "../content/fridge";
import { shop, street } from "../content/scenes";
import type { ObjectId, Point, SceneId } from "../types";
import { toCell } from "../world/grid";
import { isWalkable } from "../world/path";
import { createSession, transitionTarget, type Session } from "./session";

const walk = (session: Session, x: number, y: number) =>
  session.dispatch({ type: "walk", goal: { x, y } });

const unreachable: [string, number, number][] = [
  ["water", 8, 0],
  ["the restaurant", 7, 4],
  ["the door", 8, 6],
  ["a cell outside the scene", 16, 5],
  ["a fractional cell", 8.5, 7],
];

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
    expect(walk(session, 8, 2)).toBe(true);
    // Three steps north, then eleven round the east side: under five seconds.
    const passed = play(session, 5 * 60);

    expect(passed.filter((at) => !isWalkable(street, toCell(at)))).toEqual([]);
    expect(session.actor).toEqual({ position: { x: 8.5, y: 2.5 }, route: [] });
  });

  it("gives a resting actor a route without moving them", () => {
    const session = createSession();
    const { position } = session.actor;
    expect(walk(session, 8, 7)).toBe(true);
    expect(session.actor.position).toEqual(position);
    expect(session.actor.route).toHaveLength(3);
  });

  it("accepts the cell already occupied and keeps the same actor", () => {
    const session = createSession();
    const start = session.actor;
    expect(walk(session, 8, 10)).toBe(true);
    expect(session.actor).toBe(start);
  });

  it.each(unreachable)("rejects %s without moving anyone", (_, x, y) => {
    const session = createSession();
    const start = session.actor;
    expect(walk(session, x, y)).toBe(false);
    expect(session.actor).toBe(start);
    play(session, 30);
    expect(session.actor).toBe(start);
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

describe("a new order mid-walk", () => {
  /** Halfway through the step from (8,9) to (8,8), heading for (8,7). */
  function midStep() {
    const session = createSession();
    walk(session, 8, 7);
    play(session, 30);
    expect(session.actor.position.y).toBeCloseTo(9);
    return session;
  }

  it("finishes the current step before turning", () => {
    const session = midStep();
    const { position } = session.actor;
    expect(walk(session, 10, 9)).toBe(true);

    expect(session.actor.position).toBe(position);
    expect(session.actor.route[0]).toEqual({ x: 8, y: 8 });
    expect(session.actor.route.at(-1)).toEqual({ x: 10, y: 9 });
  });

  it("stops at once when exactly on a waypoint and told to stay", () => {
    const session = createSession();
    walk(session, 8, 7);
    session.tick(1 / 3); // one tile exactly
    expect(session.actor.position).toEqual({ x: 8.5, y: 9.5 });
    expect(session.actor.route).toHaveLength(2);

    expect(walk(session, 8, 9)).toBe(true);
    expect(session.actor).toEqual({ position: { x: 8.5, y: 9.5 }, route: [] });
    const stopped = session.actor;
    play(session, 30);
    expect(session.actor).toBe(stopped);
  });

  it.each(unreachable)("carries on after rejecting %s", (_, x, y) => {
    const session = midStep();
    const walking = session.actor;
    expect(walk(session, x, y)).toBe(false);
    expect(session.actor).toBe(walking);

    play(session, 30);
    expect(session.actor).toEqual({ position: { x: 8.5, y: 7.5 }, route: [] });
  });
});

describe.each([30, 60])("changing course at %i FPS", (fps) => {
  /** Frames that broke pace, left open ground or cut across a corner. */
  function faults(path: Point[]): Point[] {
    const onCenterLine = (value: number) => Math.abs((value % 1) - 0.5) < 1e-6;
    return path.slice(1).filter((at, i) => {
      const step = Math.hypot(at.x - path[i].x, at.y - path[i].y);
      return (
        step > 3 / fps + 1e-6 ||
        !isWalkable(street, toCell(at)) ||
        !(onCenterLine(at.x) || onCenterLine(at.y))
      );
    });
  }

  it("turns for the new goal without a jump or a cut corner", () => {
    const session = createSession();
    walk(session, 8, 2);
    const before = [session.actor.position, ...play(session, 2 * fps, fps)];
    walk(session, 2, 9);
    const after = [session.actor.position, ...play(session, 8 * fps, fps)];

    expect(faults([...before, ...after])).toEqual([]);
    expect(session.actor).toEqual({ position: { x: 2.5, y: 9.5 }, route: [] });
  });

  it("is not slowed by clicking the same goal on every frame", () => {
    const session = createSession();
    walk(session, 8, 7);
    for (let frame = 0; frame < fps; frame++) {
      expect(session.actor.route.length).toBeGreaterThan(0);
      walk(session, 8, 7);
      expect(session.actor.route.length).toBeLessThanOrEqual(3);
      session.tick(1 / fps);
    }
    expect(session.actor).toEqual({ position: { x: 8.5, y: 7.5 }, route: [] });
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

const approach = (session: Session, id: ObjectId) =>
  session.dispatch({ type: "approach", id });

const interact = (session: Session) => session.dispatch({ type: "interact" });

describe("an approach command", () => {
  it("is a walk to the site's approach", () => {
    const [approaching, walking] = [createSession(), createSession()];
    expect(approach(approaching, "entry")).toBe(walk(walking, 8, 7));
    expect(approaching.actor).toEqual(walking.actor);
    play(approaching, 60);
    expect(approaching.actor).toEqual({ position: { x: 8.5, y: 7.5 }, route: [] });
  });

  it("keeps an actor already there", () => {
    const session = createSession();
    walk(session, 8, 7);
    play(session, 60);
    const arrived = session.actor;
    expect(approach(session, "entry")).toBe(true);
    expect(session.actor).toBe(arrived);
  });

  it("turns a walk already under way", () => {
    const session = createSession();
    walk(session, 2, 10);
    play(session, 30);
    expect(approach(session, "entry")).toBe(true);
    play(session, 3 * 60);
    expect(session.actor).toEqual({ position: { x: 8.5, y: 7.5 }, route: [] });
  });

  it.each(["fridge", "exit"] as const)(
    "rejects %s, which the street does not have",
    (id) => {
      const session = createSession();
      walk(session, 2, 10);
      const walking = session.actor;
      expect(approach(session, id)).toBe(false);
      expect(session.actor).toBe(walking);
    },
  );
});

describe("an interact command", () => {
  it("succeeds at rest on the mat, without moving the actor", () => {
    const session = createSession();
    approach(session, "entry");
    play(session, 60);
    const arrived = session.actor;
    expect(interact(session)).toBe(true);
    expect(session.actor).toBe(arrived);
  });

  it("fails far from any site", () => {
    const session = createSession();
    const start = session.actor;
    expect(interact(session)).toBe(false);
    expect(session.actor).toBe(start);
  });

  it("fails while still walking up", () => {
    const session = createSession();
    approach(session, "entry");
    play(session, 59);
    expect(interact(session)).toBe(false);
  });

  it("fails while passing over the mat", () => {
    const session = createSession();
    walk(session, 7, 7);
    play(session, 2 * 60);
    walk(session, 9, 7);
    session.tick(1 / 3); // one tile: exactly on the mat, still going
    expect(session.actor.position).toEqual({ x: 8.5, y: 7.5 });
    expect(interact(session)).toBe(false);
  });

  it("fails as soon as the actor has been sent away", () => {
    const session = createSession();
    approach(session, "entry");
    play(session, 60);
    walk(session, 8, 10);
    expect(interact(session)).toBe(false);
  });
});

describe("transitionTarget", () => {
  it.each<[SceneId, ObjectId, SceneId | null]>([
    ["street", "entry", "shop"],
    ["street", "exit", null],
    ["street", "fridge", null],
    ["shop", "entry", null],
    ["shop", "exit", "street"],
    ["shop", "fridge", null],
  ])("from the %s, using %s leads to %s", (scene, site, destination) => {
    expect(transitionTarget(scene, site)).toBe(destination);
  });
});

const arrive = (session: Session) => session.dispatch({ type: "arrive" });

/** A game with the shopkeeper on the street's mat, having asked to go in. */
function atTheDoor(): Session {
  const session = createSession();
  approach(session, "entry");
  play(session, 60);
  interact(session);
  return session;
}

function inside(): Session {
  const session = atTheDoor();
  arrive(session);
  return session;
}

describe("going through a door", () => {
  it("has nowhere pending in a new game", () => {
    expect(createSession().destination).toBeNull();
  });

  it("marks the destination and stays put until arrive", () => {
    const session = atTheDoor();
    expect(session.destination).toBe("shop");
    expect(session.scene).toBe(street);
    expect(session.actor.position).toEqual({ x: 8.5, y: 7.5 });
  });

  it.each([
    ["a walk", (s: Session) => walk(s, 8, 10)],
    ["an approach", (s: Session) => approach(s, "entry")],
    ["a second interact", (s: Session) => interact(s)],
  ])("refuses %s while pending", (_, order) => {
    const session = atTheDoor();
    const waiting = session.actor;
    expect(order(session)).toBe(false);
    play(session, 60);
    expect(session.actor).toBe(waiting);
    expect(session.destination).toBe("shop");
  });

  it("enters the shop at its spawn", () => {
    const session = atTheDoor();
    expect(arrive(session)).toBe(true);
    expect(session.scene).toBe(shop);
    expect(session.destination).toBeNull();
    expect(session.actor).toEqual({ position: { x: 2.5, y: 6.5 }, route: [] });
  });

  it("returns to the street door's mat, not the street spawn", () => {
    const session = inside();
    expect(interact(session)).toBe(true);
    expect(session.destination).toBe("street");
    expect(session.scene).toBe(shop);
    expect(arrive(session)).toBe(true);
    expect(session.scene).toBe(street);
    expect(session.actor).toEqual({ position: { x: 8.5, y: 7.5 }, route: [] });
  });

  it("goes in and out any number of times", () => {
    const session = createSession();
    approach(session, "entry");
    play(session, 60);
    const visited = Array.from({ length: 6 }, () => {
      interact(session);
      arrive(session);
      return session.scene.id;
    });
    expect(visited).toEqual(["shop", "street", "shop", "street", "shop", "street"]);
  });

  it.each([
    ["in a new game", createSession],
    ["once already arrived", inside],
  ])("has nothing to arrive at %s", (_, start) => {
    const session = start();
    const [scene, actor] = [session.scene, session.actor];
    expect(arrive(session)).toBe(false);
    expect([session.scene, session.actor]).toEqual([scene, actor]);
  });
});

describe("in the shop", () => {
  it("walks by the shop's own blocked cells", () => {
    const session = inside();
    expect(walk(session, 4, 3)).toBe(false); // the island
    expect(walk(session, 8, 2)).toBe(true);
    play(session, 5 * 60);
    expect(session.actor.position).toEqual({ x: 8.5, y: 2.5 });
  });

  it("has no street door to approach", () => {
    expect(approach(inside(), "entry")).toBe(false);
  });
});

const closeFridge = (session: Session) => session.dispatch({ type: "closeFridge" });

function atTheFridge(): Session {
  const session = inside();
  approach(session, "fridge");
  play(session, 5 * 60);
  expect(session.actor).toEqual({ position: { x: 8.5, y: 2.5 }, route: [] });
  return session;
}

describe("the fridge", () => {
  const opened = () => {
    const session = atTheFridge();
    expect(interact(session)).toBe(true);
    return session;
  };

  it("is shut in a new game and on arriving at it", () => {
    expect(createSession().fridge).toBeNull();
    expect(atTheFridge().fridge).toBeNull();
  });

  it("opens from its approach, going nowhere", () => {
    const session = atTheFridge();
    const { actor } = session;
    expect(interact(session)).toBe(true);
    expect(session.fridge).toBe(starterFridge);
    expect([session.destination, session.scene]).toEqual([null, shop]);
    expect(session.actor).toBe(actor);
  });

  it.each([
    ["closeFridge", closeFridge],
    ["arrive", arrive],
  ])("refuses %s while shut", (_, order) => {
    const session = atTheFridge();
    expect(order(session)).toBe(false);
    expect(session.fridge).toBeNull();
  });

  it.each([
    ["interact", interact],
    ["a walk", (s: Session) => walk(s, 2, 6)],
    ["a walk to the same cell", (s: Session) => walk(s, 8, 2)],
    ["an approach", (s: Session) => approach(s, "exit")],
    ["arrive", arrive],
  ])("refuses %s while open, and nobody moves", (_, order) => {
    const session = opened();
    const { actor } = session;
    expect(order(session)).toBe(false);
    play(session, 60);
    expect(session.actor).toBe(actor);
    expect(session.fridge).toBe(starterFridge);
  });

  it("closes once, and then the shopkeeper can walk or open it again", () => {
    const session = opened();
    expect(closeFridge(session)).toBe(true);
    expect(session.fridge).toBeNull();
    expect(closeFridge(session)).toBe(false);
    expect(interact(session)).toBe(true);
    closeFridge(session);
    expect(walk(session, 2, 6)).toBe(true);
  });

  it("stays shut while walking up to it or away", () => {
    const session = inside();
    approach(session, "fridge");
    play(session, 60);
    expect(interact(session)).toBe(false);
    play(session, 5 * 60);
    walk(session, 2, 6);
    expect(interact(session)).toBe(false);
    expect(session.fridge).toBeNull();
  });

  it.each([
    [7, 2],
    [9, 2],
    [8, 3],
    [9, 1],
  ])("stays shut from (%i,%i)", (x, y) => {
    const session = inside();
    walk(session, x, y);
    play(session, 5 * 60);
    expect(session.actor.position).toEqual({ x: x + 0.5, y: y + 0.5 });
    expect(interact(session)).toBe(false);
    expect(session.fridge).toBeNull();
  });

  it("cannot be closed or opened on the way through a door", () => {
    const session = inside();
    interact(session);
    expect(session.destination).toBe("street");
    expect(closeFridge(session)).toBe(false);
    expect(interact(session)).toBe(false);
    expect(session.fridge).toBeNull();
    expect(arrive(session)).toBe(true);
  });

  it("holds the same lots after ten looks", () => {
    const before = structuredClone(starterFridge);
    const session = atTheFridge();
    for (let i = 0; i < 10; i++) {
      expect(interact(session)).toBe(true);
      expect(session.fridge).toEqual(before);
      expect(closeFridge(session)).toBe(true);
    }
  });
});

const takeSome = (session: Session, grams = 200) =>
  session.dispatch({ type: "take", shelf: "Top shelf", lotId: "mushroom-01", grams });
const putOn = (session: Session, shelf = "Lower shelf") =>
  session.dispatch({ type: "putBack", shelf });

/** Lots on each shelf as grams, read from the open fridge. */
const grams = (session: Session) =>
  session.fridge!.shelves.map(({ lots }) => lots.map((lot) => lot.grams));

describe("taking stock", () => {
  const opened = () => {
    const session = atTheFridge();
    interact(session);
    return session;
  };

  it("starts with empty hands", () => {
    expect(createSession().carried).toBeNull();
    expect(opened().carried).toBeNull();
  });

  it("moves grams from the open fridge to the hand and back", () => {
    const session = opened();
    expect(takeSome(session)).toBe(true);
    expect(grams(session)).toEqual([[300], [300]]);
    expect(session.carried).toMatchObject({ lotId: "mushroom-01", grams: 200 });
    expect(putOn(session)).toBe(true);
    expect(grams(session)).toEqual([[300], [300, 200]]);
    expect(session.carried).toBeNull();
    expect(starterFridge.shelves[0].lots[0].grams).toBe(500);
  });

  it("changes nothing when the move is refused", () => {
    const session = opened();
    const { fridge } = session;
    expect(takeSome(session, 501)).toBe(false);
    expect(putOn(session)).toBe(false);
    expect([session.fridge, session.carried]).toEqual([fridge, null]);
  });

  it("is refused while the fridge is shut", () => {
    const session = opened();
    takeSome(session);
    closeFridge(session);
    const held = session.carried;
    expect(takeSome(session)).toBe(false);
    expect(putOn(session)).toBe(false);
    expect([session.fridge, session.carried]).toEqual([null, held]);
  });

  it("is refused on the way through a door", () => {
    const session = opened();
    takeSome(session);
    closeFridge(session);
    approach(session, "exit");
    play(session, 5 * 60);
    interact(session);
    expect(session.destination).toBe("street");
    expect(takeSome(session)).toBe(false);
    expect(putOn(session)).toBe(false);
    expect(session.carried!.grams).toBe(200);
  });

  it("keeps the shelves and the hand through the street and back", () => {
    const session = opened();
    takeSome(session);
    closeFridge(session);
    expect(walk(session, 2, 6)).toBe(true);
    play(session, 5 * 60);
    expect(session.carried!.grams).toBe(200);

    approach(session, "exit");
    play(session, 5 * 60);
    interact(session);
    arrive(session);
    expect(session.scene).toBe(street);
    expect(session.carried!.grams).toBe(200);

    interact(session);
    arrive(session);
    approach(session, "fridge");
    play(session, 5 * 60);
    interact(session);
    expect(grams(session)).toEqual([[300], [300]]);
    expect(session.carried!.grams).toBe(200);
    expect(putOn(session, "Top shelf")).toBe(true);
    expect(grams(session)).toEqual([[500], [300]]);
  });

  it("still holds nobody and refuses other orders after a take", () => {
    const session = opened();
    takeSome(session);
    const { actor } = session;
    expect(walk(session, 2, 6)).toBe(false);
    expect(interact(session)).toBe(false);
    play(session, 60);
    expect(session.actor).toBe(actor);
  });
});
