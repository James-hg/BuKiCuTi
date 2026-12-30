import { describe, expect, it } from "vitest";
import { shop, street } from "../content/scenes";
import { suppliers } from "../content/suppliers";
import { conditionOf } from "../kitchen/food";
import { stockFridge } from "../kitchen/lot.fake";
import type { ObjectId, Point } from "../types";
import { toCell } from "../world/grid";
import { isWalkable } from "../world/path";
import type { Command, Refusal } from "./commands";
import { Game } from "./game";
import { gameInShop, openAt } from "./game.fake";

const FRAME = 1 / 60;
const run = (game: Game, seconds: number, frame = FRAME) => {
  for (let t = 0; t < seconds; t += frame) game.tick(frame);
};
const must = (game: Game, command: Command) => expect(game.dispatch(command)).toEqual({ ok: true });
const goTo = openAt;
const enterShop = gameInShop;
const balanced = (game: Game) => {
  const r = game.snapshot().report;
  expect(r.storedGrams + r.carriedGrams + r.binnedGrams).toBe(r.receivedGrams);
  expect(r.openingCents - r.spentCents).toBe(r.cashCents);
  return r;
};
const close: Command = { type: "closePanel" };

it("plays the whole sprint: order, wait, receive, store, take, spoil, bin", () => {
  const game = enterShop();
  goTo(game, "orders");
  must(game, { type: "placeOrder", supplierId: "harbour", basket: { "harbour-mushrooms-2kg": 1 } });
  must(game, { type: "placeOrder", supplierId: "valley", basket: { "valley-napa-cabbage-1kg": 2, "valley-mushrooms-500g": 1 } });
  expect(game.snapshot().cashCents).toBe(4000 - 1400 - 480 - 325);
  expect(game.dispatch({ type: "placeOrder", supplierId: "valley", basket: { "valley-mushrooms-2kg": 2 } })).toEqual({ ok: false, reason: "tooExpensive" });
  expect(game.dispatch({ type: "placeOrder", supplierId: "valley", basket: {} })).toEqual({ ok: false, reason: "emptyOrder" });
  for (const [id, lotId, grams, shelf] of [
    ["order-1", "order-1/harbour-mushrooms-2kg", 2000, "top"],
    ["order-2", "order-2/valley-napa-cabbage-1kg", 2000, "lower"],
  ] as const) {
    must(game, { type: "waitForDelivery" });
    must(game, close);
    goTo(game, "crate");
    must(game, { type: "receiveOrder", orderId: id });
    expect(game.dispatch({ type: "receiveOrder", orderId: id })).toEqual({ ok: false, reason: "notFound" });
    must(game, { type: "take", from: "crate", lotId, grams });
    must(game, close);
    goTo(game, "fridge");
    must(game, { type: "put", to: shelf });
    must(game, close);
    balanced(game);
    goTo(game, "orders");
  }
  expect(game.dispatch({ type: "waitForDelivery" })).toEqual({ ok: false, reason: "nothingComing" });
  expect(balanced(game).receivedGrams).toBe(4500);
  must(game, close);
  goTo(game, "fridge");
  must(game, { type: "take", from: "top", lotId: "order-1/harbour-mushrooms-2kg", grams: 200 });
  expect(game.dispatch({ type: "take", from: "lower", lotId: "order-2/valley-napa-cabbage-1kg", grams: 1 })).toEqual({ ok: false, reason: "handsFull" });
  expect(game.dispatch({ type: "take", from: "crate", lotId: "order-2/valley-mushrooms-500g", grams: 1 })).toEqual({ ok: false, reason: "notFound" });
  must(game, close);
  run(game, 200);
  expect(conditionOf(game.snapshot().hands!)).toBe("Spoiled");
  expect(conditionOf(game.snapshot().fridge.shelves[0].contents[0])).not.toBe("Spoiled");
  goTo(game, "bin");
  must(game, { type: "put", to: "bin" });
  const report = balanced(game);
  expect(report).toMatchObject({ binnedGrams: 200, storedGrams: 4300, carriedGrams: 0 });
  // Plain data: it survives a trip through JSON, as a save would need.
  expect(JSON.parse(JSON.stringify(game.snapshot()))).toEqual(game.snapshot());
});

it("refuses to overfill a shelf", () => {
  const game = enterShop();
  goTo(game, "orders");
  must(game, { type: "placeOrder", supplierId: "valley", basket: { "valley-mushrooms-2kg": 2 } });
  must(game, { type: "waitForDelivery" });
  must(game, close);
  goTo(game, "crate");
  must(game, { type: "receiveOrder", orderId: "order-1" });
  must(game, { type: "take", from: "crate", lotId: "order-1/valley-mushrooms-2kg", grams: 4000 });
  must(game, close);
  goTo(game, "fridge");
  expect(game.dispatch({ type: "put", to: "top" })).toEqual({ ok: false, reason: "noRoom" });
});

it("gives the same result at any frame rate", () => {
  const at = (frame: number) => {
    const game = enterShop();
    goTo(game, "fridge");
    const start = game.clock.now;
    while (game.clock.now < start + 60) game.tick(frame);
    return game.kitchen.fridge.actualC;
  };
  expect(at(1 / 30)).toBe(at(1 / 144));
  expect(at(1 / 60)).toBe(9);
});

it("wears food left at the door as if it had been unpacked at once", () => {
  const wearAfter = (receiveFirst: boolean) => {
    const game = enterShop();
    goTo(game, "orders");
    must(game, { type: "placeOrder", supplierId: "harbour", basket: { "harbour-mushrooms-500g": 1 } });
    must(game, { type: "waitForDelivery" });
    must(game, close);
    goTo(game, "crate");
    const until = game.clock.now + 100;
    if (receiveFirst) must(game, { type: "receiveOrder", orderId: "order-1" });
    while (game.clock.now < until) game.tick(FRAME);
    if (!receiveFirst) must(game, { type: "receiveOrder", orderId: "order-1" });
    return game.snapshot().crate.contents[0].wear;
  };
  expect(wearAfter(true)).toBe(wearAfter(false));
});

it("bumps `changes` whenever the snapshot changes, and only then", () => {
  const game = enterShop();
  let shown = game.changes;
  let last = JSON.stringify(game.snapshot());
  must(game, { type: "approach", id: "fridge" });
  shown = game.changes; last = JSON.stringify(game.snapshot());
  let quiet = 0;
  for (let i = 0; i < 600; i++) {
    game.tick(FRAME);
    const now = JSON.stringify(game.snapshot());
    expect(game.changes !== shown).toBe(now !== last);
    if (now === last) quiet++;
    shown = game.changes; last = now;
  }
  expect(quiet).toBeGreaterThan(500);
});

it("keeps thrown-away food in the bin", () => {
  const game = enterShop();
  goTo(game, "orders");
  must(game, { type: "placeOrder", supplierId: "harbour", basket: { "harbour-mushrooms-500g": 1 } });
  must(game, { type: "waitForDelivery" });
  goTo(game, "crate");
  must(game, { type: "receiveOrder", orderId: "order-1" });
  must(game, { type: "take", from: "crate", lotId: "order-1/harbour-mushrooms-500g", grams: 500 });
  goTo(game, "bin");
  must(game, { type: "put", to: "bin" });
  expect(game.dispatch({ type: "take", from: "bin", lotId: "order-1/harbour-mushrooms-500g", grams: 500 })).toEqual({ ok: false, reason: "notFound" });
  balanced(game);
});

it("ignores a frame of no length, or none at all", () => {
  const game = enterShop();
  for (const seconds of [0, -1, NaN, Infinity]) game.tick(seconds);
  expect(game.clock.now).toBe(420);
  run(game, 1.01);
  expect(game.clock.now).toBe(422);
});

it("counts minutes the same from any frame rate over a whole day", () => {
  const minutes = (frame: number) => {
    const game = enterShop();
    const frames = Math.round(720 / frame);
    for (let i = 0; i < frames; i++) game.tick(frame);
    return game.clock.now - 420;
  };
  for (const rate of [24, 30, 60, 75, 120, 144]) expect(Math.abs(minutes(1 / rate) - 1440)).toBeLessThanOrEqual(1);
});

// The game as the player meets it: a new game, its street and its real shop.

const OK = { ok: true };
const no = (reason: Refusal) => ({ ok: false, reason });

const walk = (game: Game, x: number, y: number) =>
  game.dispatch({ type: "walk", goal: { x, y } });
const approach = (game: Game, id: ObjectId) => game.dispatch({ type: "approach", id });
const interact = (game: Game) => game.dispatch({ type: "interact" });
const arrive = (game: Game) => game.dispatch({ type: "arrive" });
const closePanel = (game: Game) => game.dispatch(close);
const actorOf = (game: Game) => game.shopkeeper.actor;

/** Ticks `frames` frames at `fps`, returning the position after each one. */
function play(game: Game, frames: number, fps = 60): Point[] {
  return Array.from({ length: frames }, () => {
    game.tick(1 / fps);
    return actorOf(game).position;
  });
}

/** A new game with the shopkeeper on the street's mat, having asked to go in. */
function atTheDoor(): Game {
  const game = new Game();
  approach(game, "entry");
  play(game, 60);
  interact(game);
  return game;
}

function inside(): Game {
  const game = atTheDoor();
  arrive(game);
  return game;
}

function atTheFridge(): Game {
  const game = inside();
  approach(game, "fridge");
  play(game, 5 * 60);
  expect(actorOf(game)).toEqual({ position: { x: 8.5, y: 2.5 }, route: [] });
  return game;
}

/** The fridge open on the starter stock. */
function atTheShelves(): Game {
  const game = atTheFridge();
  stockFridge(game.kitchen);
  must(game, { type: "interact" });
  return game;
}

/** Ways to where nobody can stand. */
const unreachable: [string, number, number][] = [
  ["water", 8, 0],
  ["the restaurant", 7, 4],
  ["the door", 8, 6],
  ["a cell outside the scene", 16, 5],
  ["a fractional cell", 8.5, 7],
];

describe("a new game", () => {
  it("opens on day 1 at 7:00 AM with $40.00, on the street with empty hands", () => {
    const snapshot = new Game().snapshot();
    expect(snapshot).toMatchObject({
      day: 1,
      minuteOfDay: 420,
      cashCents: 4000,
      scene: "street",
      hands: null,
      panel: null,
      prompt: null,
      fridge: { name: "Fridge 01", actualC: 3, targetC: 3, doorOpen: false },
    });
  });

  it("has no food anywhere, and $40.00 to buy some", () => {
    const { fridge, crate, hands, orders, report, cashCents } = new Game().snapshot();
    expect(fridge.shelves.map(({ contents }) => contents)).toEqual([[], []]);
    expect([crate.contents, hands, orders, cashCents]).toEqual([[], null, [], 4000]);
    expect(report).toEqual({
      receivedGrams: 0,
      storedGrams: 0,
      carriedGrams: 0,
      heatingGrams: 0,
      usedGrams: 0,
      binnedGrams: 0,
      openingCents: 4000,
      spentCents: 0,
      teaCents: 0,
      earnedCents: 0,
      cashCents: 4000,
    });
  });

  it("has its own shopkeeper and its own shelves", () => {
    const first = new Game();
    stockFridge(first.kitchen);
    walk(first, 8, 7);
    play(first, 60);
    const second = new Game();
    expect(actorOf(second).position).toEqual({ x: 8.5, y: 10.5 });
    expect(second.kitchen.fridge.shelves.map(({ grams }) => grams)).toEqual([0, 0]);
  });
});

describe("walking", () => {
  it.each([30, 60])("covers (8,10) to (8,7) in one active second at %i FPS", (fps) => {
    const game = new Game();
    walk(game, 8, 7);
    play(game, fps - 1, fps);
    expect(actorOf(game).route).toEqual([{ x: 8, y: 7 }]);
    expect(actorOf(game).position.y).toBeCloseTo(7.5 + 3 / fps);
    play(game, 1, fps);
    expect(actorOf(game)).toEqual({ position: { x: 8.5, y: 7.5 }, route: [] });
  });

  it("follows open pavement round the restaurant", () => {
    const game = new Game();
    expect(walk(game, 8, 2)).toEqual(OK);
    // Three steps north, then eleven round the east side: under five seconds.
    const passed = play(game, 5 * 60);
    expect(passed.filter((at) => !isWalkable(street, toCell(at)))).toEqual([]);
    expect(actorOf(game)).toEqual({ position: { x: 8.5, y: 2.5 }, route: [] });
  });

  it("accepts the cell already occupied and keeps the same actor", () => {
    const game = new Game();
    const start = actorOf(game);
    expect(walk(game, 8, 10)).toEqual(OK);
    expect(actorOf(game)).toBe(start);
  });

  it.each(unreachable)("refuses %s without moving anyone", (_, x, y) => {
    const game = new Game();
    const start = actorOf(game);
    expect(walk(game, x, y)).toEqual(no("noWayThere"));
    play(game, 30);
    expect(actorOf(game)).toBe(start);
  });

  it("is taken again once at rest", () => {
    const game = new Game();
    walk(game, 8, 7);
    play(game, 60);
    walk(game, 10, 7);
    play(game, 40);
    expect(actorOf(game)).toEqual({ position: { x: 10.5, y: 7.5 }, route: [] });
  });

  it("stops at once when exactly on a waypoint and told to stay", () => {
    const game = new Game();
    walk(game, 8, 7);
    game.tick(1 / 3); // one tile exactly
    expect(actorOf(game).position).toEqual({ x: 8.5, y: 9.5 });
    expect(walk(game, 8, 9)).toEqual(OK);
    expect(actorOf(game)).toEqual({ position: { x: 8.5, y: 9.5 }, route: [] });
    const stopped = actorOf(game);
    play(game, 30);
    expect(actorOf(game)).toBe(stopped);
  });

  it.each(unreachable)("carries on after refusing %s mid-step", (_, x, y) => {
    const game = new Game();
    walk(game, 8, 7);
    play(game, 30);
    const walking = actorOf(game);
    expect(walk(game, x, y)).toEqual(no("noWayThere"));
    expect(actorOf(game)).toBe(walking);
    play(game, 30);
    expect(actorOf(game)).toEqual({ position: { x: 8.5, y: 7.5 }, route: [] });
  });

  it.each([30, 60])("turns for a new goal without a jump or a cut corner at %i FPS", (fps) => {
    const onCenterLine = (value: number) => Math.abs((value % 1) - 0.5) < 1e-6;
    const game = new Game();
    walk(game, 8, 2);
    const before = [actorOf(game).position, ...play(game, 2 * fps, fps)];
    walk(game, 2, 9);
    const path = [...before, ...play(game, 8 * fps, fps)];
    const faults = path.slice(1).filter((at, i) => {
      const step = Math.hypot(at.x - path[i].x, at.y - path[i].y);
      return (
        step > 3 / fps + 1e-6 ||
        !isWalkable(street, toCell(at)) ||
        !(onCenterLine(at.x) || onCenterLine(at.y))
      );
    });
    expect(faults).toEqual([]);
    expect(actorOf(game)).toEqual({ position: { x: 2.5, y: 9.5 }, route: [] });
  });

  it.each([30, 60])("is not slowed by clicking the same goal every frame at %i FPS", (fps) => {
    const game = new Game();
    walk(game, 8, 7);
    for (let frame = 0; frame < fps; frame++) {
      expect(actorOf(game).route.length).toBeGreaterThan(0);
      walk(game, 8, 7);
      expect(actorOf(game).route.length).toBeLessThanOrEqual(3);
      game.tick(1 / fps);
    }
    expect(actorOf(game)).toEqual({ position: { x: 8.5, y: 7.5 }, route: [] });
  });
});

describe("approaching a spot and using it", () => {
  it("is a walk to the spot's approach", () => {
    const [approaching, walking] = [new Game(), new Game()];
    expect(approach(approaching, "entry")).toEqual(walk(walking, 8, 7));
    expect(actorOf(approaching)).toEqual(actorOf(walking));
  });

  it("keeps an actor already there", () => {
    const game = new Game();
    walk(game, 8, 7);
    play(game, 60);
    const arrived = actorOf(game);
    expect(approach(game, "entry")).toEqual(OK);
    expect(actorOf(game)).toBe(arrived);
  });

  it("turns a walk already under way", () => {
    const game = new Game();
    walk(game, 2, 10);
    play(game, 30);
    expect(approach(game, "entry")).toEqual(OK);
    play(game, 3 * 60);
    expect(actorOf(game)).toEqual({ position: { x: 8.5, y: 7.5 }, route: [] });
  });

  it.each(["fridge", "exit"] as const)("finds no %s on the street", (id) => {
    const game = new Game();
    walk(game, 2, 10);
    const walking = actorOf(game);
    expect(approach(game, id)).toEqual(no("notFound"));
    expect(actorOf(game)).toBe(walking);
  });

  it("uses the door from the mat without moving", () => {
    const game = new Game();
    approach(game, "entry");
    play(game, 60);
    const arrived = actorOf(game);
    expect(interact(game)).toEqual(OK);
    expect(actorOf(game)).toBe(arrived);
  });

  it("has nothing to use far from any spot, or while still walking up", () => {
    const game = new Game();
    expect(interact(game)).toEqual(no("nothingHere"));
    approach(game, "entry");
    play(game, 59);
    expect(interact(game)).toEqual(no("nothingHere"));
  });

  it("has nothing to use once sent away", () => {
    const game = new Game();
    approach(game, "entry");
    play(game, 60);
    walk(game, 8, 10);
    expect(interact(game)).toEqual(no("nothingHere"));
  });
});

describe("going through a door", () => {
  it("has nowhere pending in a new game", () => {
    expect(new Game().destination).toBeNull();
  });

  it("marks the destination, offers nothing and stays put until arrive", () => {
    const game = atTheDoor();
    expect(game.destination).toBe("shop");
    expect(game.snapshot()).toMatchObject({ scene: "street", prompt: null });
    expect(actorOf(game).position).toEqual({ x: 8.5, y: 7.5 });
  });

  it.each<[string, (game: Game) => unknown]>([
    ["a walk", (game) => walk(game, 8, 10)],
    ["an approach", (game) => approach(game, "entry")],
    ["a second interact", (game) => interact(game)],
    ["closing a panel", (game) => closePanel(game)],
  ])("refuses %s on the way", (_, order) => {
    const game = atTheDoor();
    const waiting = actorOf(game);
    expect(order(game)).toEqual(no("notNow"));
    play(game, 60);
    expect(actorOf(game)).toBe(waiting);
    expect(game.destination).toBe("shop");
  });

  it("enters the shop on its mat", () => {
    const game = atTheDoor();
    expect(arrive(game)).toEqual(OK);
    expect(game.shopkeeper.scene).toBe(shop);
    expect(game.destination).toBeNull();
    expect(actorOf(game)).toEqual({ position: { x: 2.5, y: 6.5 }, route: [] });
  });

  it("returns to the street door's mat, not the street spawn", () => {
    const game = inside();
    expect(interact(game)).toEqual(OK);
    expect([game.destination, game.shopkeeper.scene]).toEqual(["street", shop]);
    expect(arrive(game)).toEqual(OK);
    expect(game.shopkeeper.scene).toBe(street);
    expect(actorOf(game)).toEqual({ position: { x: 8.5, y: 7.5 }, route: [] });
  });

  it("goes in and out any number of times", () => {
    const game = new Game();
    approach(game, "entry");
    play(game, 60);
    const visited = Array.from({ length: 6 }, () => {
      interact(game);
      arrive(game);
      return game.snapshot().scene;
    });
    expect(visited).toEqual(["shop", "street", "shop", "street", "shop", "street"]);
  });

  it.each([
    ["in a new game", () => new Game()],
    ["once already arrived", inside],
  ])("has nothing to arrive at %s", (_, start) => {
    const game = start();
    const [scene, actor] = [game.shopkeeper.scene, actorOf(game)];
    expect(arrive(game)).toEqual(no("notNow"));
    expect([game.shopkeeper.scene, actorOf(game)]).toEqual([scene, actor]);
  });

  it("walks by the shop's own blocked cells, with no street door to approach", () => {
    const game = inside();
    expect(walk(game, 4, 3)).toEqual(no("noWayThere")); // the island
    expect(approach(game, "entry")).toEqual(no("notFound"));
    expect(walk(game, 8, 2)).toEqual(OK);
    play(game, 5 * 60);
    expect(actorOf(game).position).toEqual({ x: 8.5, y: 2.5 });
  });
});

describe("the fridge", () => {
  it("is shut on arriving at it", () => {
    expect(atTheFridge().snapshot()).toMatchObject({ panel: null, fridge: { doorOpen: false } });
  });

  it("opens from its approach, going nowhere", () => {
    const game = atTheFridge();
    const actor = actorOf(game);
    expect(interact(game)).toEqual(OK);
    expect(game.snapshot()).toMatchObject({
      panel: "fridge",
      prompt: null,
      scene: "shop",
      fridge: { doorOpen: true },
    });
    expect([game.destination, actorOf(game)]).toEqual([null, actor]);
  });

  it.each<[string, (game: Game) => unknown]>([
    ["closing it", (game) => closePanel(game)],
    ["arrive", (game) => arrive(game)],
  ])("refuses %s while shut", (_, order) => {
    const game = atTheFridge();
    expect(order(game)).toEqual(no("notNow"));
    expect(game.snapshot().panel).toBeNull();
  });

  it.each<[string, (game: Game) => unknown]>([
    ["interact", (game) => interact(game)],
    ["a walk", (game) => walk(game, 2, 6)],
    ["a walk to the same cell", (game) => walk(game, 8, 2)],
    ["an approach", (game) => approach(game, "exit")],
    ["arrive", (game) => arrive(game)],
  ])("refuses %s while open, and nobody moves", (_, order) => {
    const game = atTheShelves();
    const actor = actorOf(game);
    expect(order(game)).toEqual(no("notNow"));
    play(game, 60);
    expect(actorOf(game)).toBe(actor);
    expect(game.snapshot().panel).toBe("fridge");
  });

  it("closes once, and then the shopkeeper can walk or open it again", () => {
    const game = atTheShelves();
    expect(closePanel(game)).toEqual(OK);
    expect(game.snapshot()).toMatchObject({ panel: null, fridge: { doorOpen: false } });
    expect(closePanel(game)).toEqual(no("notNow"));
    expect(interact(game)).toEqual(OK);
    closePanel(game);
    expect(walk(game, 2, 6)).toEqual(OK);
  });

  it("stays shut while walking up to it or away", () => {
    const game = inside();
    approach(game, "fridge");
    play(game, 60);
    expect(interact(game)).toEqual(no("nothingHere"));
    play(game, 5 * 60);
    walk(game, 2, 6);
    expect(interact(game)).toEqual(no("nothingHere"));
  });

  it.each([
    [7, 2],
    [9, 2],
    [8, 3],
    [9, 1],
  ])("stays shut from (%i,%i)", (x, y) => {
    const game = inside();
    walk(game, x, y);
    play(game, 5 * 60);
    expect(actorOf(game).position).toEqual({ x: x + 0.5, y: y + 0.5 });
    expect(interact(game)).toEqual(no("nothingHere"));
  });

  it("cannot be closed or opened on the way through a door", () => {
    const game = inside();
    interact(game);
    expect(game.destination).toBe("street");
    expect(closePanel(game)).toEqual(no("notNow"));
    expect(interact(game)).toEqual(no("notNow"));
    expect(arrive(game)).toEqual(OK);
  });

  it("holds the same food after ten looks", () => {
    const game = atTheShelves();
    const before = game.snapshot().fridge.shelves;
    for (let i = 0; i < 10; i++) {
      must(game, close);
      must(game, { type: "interact" });
      expect(game.snapshot().fridge.shelves).toEqual(before);
    }
  });
});

const takeTop = (game: Game, grams = 200) =>
  game.dispatch({ type: "take", from: "top", lotId: "mushroom-01", grams });
const putOn = (game: Game, to = "lower") => game.dispatch({ type: "put", to });

/** Each shelf's lots as `id grams`, in order. */
const rows = (game: Game) =>
  game.snapshot().fridge.shelves.map(({ contents }) =>
    contents.map(({ lot, grams }) => `${lot.id} ${grams}`),
  );

describe("taking food and putting it back", () => {
  it("shrinks that lot, leaves every other alone and fills the hand", () => {
    const game = atTheShelves();
    const lower = game.snapshot().fridge.shelves[1];
    expect(takeTop(game)).toEqual(OK);
    expect(rows(game)).toEqual([["mushroom-01 300"], ["mushroom-02 300"]]);
    expect(game.snapshot().fridge.shelves[1]).toEqual(lower);
    expect(game.snapshot().hands).toMatchObject({ lot: { id: "mushroom-01" }, grams: 200 });
  });

  it("starts a row of the same lot on another shelf", () => {
    const game = atTheShelves();
    takeTop(game);
    expect(putOn(game)).toEqual(OK);
    expect(rows(game)).toEqual([["mushroom-01 300"], ["mushroom-02 300", "mushroom-01 200"]]);
    expect(game.snapshot().hands).toBeNull();
  });

  it("joins its lot's row on a shelf that still has it", () => {
    const game = atTheShelves();
    takeTop(game);
    expect(putOn(game, "top")).toEqual(OK);
    expect(rows(game)).toEqual([["mushroom-01 500"], ["mushroom-02 300"]]);
  });

  it("fills a bare shelf again", () => {
    const game = atTheShelves();
    takeTop(game, 500);
    expect(rows(game)).toEqual([[], ["mushroom-02 300"]]);
    putOn(game, "top");
    expect(rows(game)).toEqual([["mushroom-01 500"], ["mushroom-02 300"]]);
  });

  it("adds more of the lot already in hand", () => {
    const game = atTheShelves();
    takeTop(game);
    expect(takeTop(game, 50)).toEqual(OK);
    expect(rows(game)).toEqual([["mushroom-01 250"], ["mushroom-02 300"]]);
    expect(game.snapshot().hands?.grams).toBe(250);
  });

  it("adds from the same lot's other shelf", () => {
    const game = atTheShelves();
    takeTop(game);
    putOn(game);
    takeTop(game, 100);
    must(game, { type: "take", from: "lower", lotId: "mushroom-01", grams: 200 });
    expect(game.snapshot().hands?.grams).toBe(300);
    expect(rows(game)).toEqual([["mushroom-01 200"], ["mushroom-02 300"]]);
  });

  it("refuses a second lot while carrying one", () => {
    const game = atTheShelves();
    takeTop(game);
    expect(
      game.dispatch({ type: "take", from: "lower", lotId: "mushroom-02", grams: 50 }),
    ).toEqual(no("handsFull"));
  });

  it.each([0, -50, 0.5, 199.5, NaN, Infinity, 501])("refuses to take %s g", (grams) => {
    const game = atTheShelves();
    const before = game.snapshot();
    expect(takeTop(game, grams)).toEqual(no("badAmount"));
    expect(game.snapshot()).toEqual(before);
  });

  it.each([
    ["shelf", "door", "mushroom-01"],
    ["lot", "top", "tofu-01"],
    ["lot on this shelf", "lower", "mushroom-01"],
  ])("finds no such %s to take from", (_, from, lotId) => {
    const game = atTheShelves();
    expect(game.dispatch({ type: "take", from, lotId, grams: 50 })).toEqual(no("notFound"));
  });

  it("has nothing to put back with empty hands, and no unknown shelf", () => {
    const game = atTheShelves();
    expect(putOn(game)).toEqual(no("handsEmpty"));
    takeTop(game);
    expect(putOn(game, "door")).toEqual(no("notFound"));
    expect(game.snapshot().hands?.grams).toBe(200);
  });

  it("cannot take or put with the fridge shut", () => {
    const game = atTheShelves();
    takeTop(game);
    closePanel(game);
    const before = game.snapshot();
    expect(takeTop(game)).toEqual(no("notFound"));
    expect(putOn(game)).toEqual(no("notFound"));
    expect(game.snapshot()).toEqual(before);
  });

  it("cannot take or put on the way through a door", () => {
    const game = atTheShelves();
    takeTop(game);
    closePanel(game);
    approach(game, "exit");
    play(game, 5 * 60);
    interact(game);
    expect(game.destination).toBe("street");
    expect(takeTop(game)).toEqual(no("notNow"));
    expect(putOn(game)).toEqual(no("notNow"));
    expect(game.snapshot().hands?.grams).toBe(200);
  });

  it("keeps the shelves and the hand through the door, the fridge and the door again", () => {
    const game = atTheShelves();
    takeTop(game);
    closePanel(game);
    approach(game, "exit");
    play(game, 5 * 60);
    interact(game);
    arrive(game);
    expect(game.snapshot()).toMatchObject({ scene: "street", hands: { grams: 200 } });

    interact(game);
    arrive(game);
    approach(game, "fridge");
    play(game, 5 * 60);
    interact(game);
    expect(rows(game)).toEqual([["mushroom-01 300"], ["mushroom-02 300"]]);
    expect(game.snapshot().hands?.grams).toBe(200);
    expect(putOn(game, "top")).toEqual(OK);
    expect(rows(game)).toEqual([["mushroom-01 500"], ["mushroom-02 300"]]);
  });

  it("keeps every gram through any mix of moves, and changes no earlier snapshot", () => {
    const moves: Command[] = ["top", "lower"].flatMap((shelf) => [
      { type: "put", to: shelf } as const,
      ...["mushroom-01", "mushroom-02"].flatMap((lotId) =>
        [50, 200, 350].map((grams) => ({ type: "take", from: shelf, lotId, grams }) as const),
      ),
    ]);
    const game = atTheShelves();
    let made = 0;
    // A fixed scramble, so a failure can be repeated.
    for (let i = 0, seed = 1; i < 2000; i++) {
      seed = (seed * 48271) % 2147483647;
      const before = game.snapshot();
      const copy = structuredClone(before);
      const reply = game.dispatch(moves[seed % moves.length]);
      expect(before).toEqual(copy);
      if (!reply.ok) continue;
      made++;
      const { fridge, hands, report } = game.snapshot();
      const shelved = fridge.shelves.reduce((sum, { grams }) => sum + grams, 0);
      expect(shelved + (hands?.grams ?? 0)).toBe(800);
      expect(report.storedGrams + report.carriedGrams).toBe(800);
      for (const { contents } of fridge.shelves) {
        expect(new Set(contents.map(({ lot }) => lot.id)).size).toBe(contents.length);
      }
    }
    expect(made).toBeGreaterThan(200);
  });
});

describe("time", () => {
  /** Game minutes that pass in ten seconds of play, in half-second steps. */
  const tenSeconds = (game: Game) => {
    const before = game.clock.now;
    for (let i = 0; i < 20; i++) game.tick(0.5);
    return game.clock.now - before;
  };

  it.each([
    ["standing", () => new Game()],
    [
      "walking",
      () => {
        const game = new Game();
        walk(game, 2, 2);
        return game;
      },
    ],
    ["at the open fridge", atTheShelves],
  ])("passes a game minute every half second while %s", (_, start) => {
    expect(tenSeconds(start())).toBe(20);
  });

  it("waits on the way through a door until the shopkeeper has arrived", () => {
    const game = atTheDoor();
    const before = game.snapshot();
    expect(tenSeconds(game)).toBe(0);
    expect(game.snapshot()).toEqual(before);
    arrive(game);
    expect(tenSeconds(game)).toBe(20);
  });

  it("turns over to day 2 at midnight", () => {
    const game = new Game();
    // 17 hours of half-second minutes, from 7 AM.
    for (let i = 0; i < 17 * 60 - 1; i++) game.tick(0.5);
    expect(game.snapshot()).toMatchObject({ day: 1, minuteOfDay: 1439 });
    game.tick(0.5);
    expect(game.snapshot()).toMatchObject({ day: 2, minuteOfDay: 0, now: 1440 });
  });

  it("warms the open fridge a tenth of a degree a minute, and cools it once shut", () => {
    const game = atTheShelves();
    for (let i = 0; i < 10; i++) game.tick(0.5);
    expect(game.snapshot().fridge).toMatchObject({ actualC: 4, targetC: 3, doorOpen: true });
    must(game, close);
    for (let i = 0; i < 4; i++) game.tick(0.5);
    expect(game.snapshot().fridge).toMatchObject({ actualC: 3.6, doorOpen: false });
    for (let i = 0; i < 20; i++) game.tick(0.5);
    expect(game.snapshot().fridge.actualC).toBe(3);
  });

  it("offers the same prompt object in every snapshot", () => {
    const game = atTheFridge();
    const { prompt } = game.snapshot();
    expect(prompt?.id).toBe("fridge");
    game.tick(1);
    expect(game.snapshot().prompt).toBe(prompt);
    must(game, { type: "interact" });
    expect(game.snapshot().prompt).toBeNull();
    must(game, close);
    expect(game.snapshot().prompt).toBe(prompt);
  });
});

// The whole loop as the player meets it: in through the street door, to the real
// shop's own spots, and waiting out each delivery.

/** Lets time run up to game minute `at`, in half-second steps. */
const until = (game: Game, at: number) => {
  while (game.clock.now < at) game.tick(0.5);
};
const arrivalOf = (game: Game, index: number) => game.orderBook.orders[index].arrivesAt;

const order = (game: Game, supplierId: string, basket: Record<string, number>) =>
  must(game, { type: "placeOrder", supplierId, basket });
const receive = (game: Game, orderId: string) => must(game, { type: "receiveOrder", orderId });
const takeFrom = (game: Game, from: string, lotId: string, grams: number) =>
  must(game, { type: "take", from, lotId, grams });

/** Walks to a spot of the real shop and opens it, as a player would. */
function use(game: Game, id: "fridge" | "orders" | "crate" | "bin"): void {
  if (game.panel) must(game, close);
  openAt(game, id);
  expect(game.shopkeeper.scene).toBe(shop);
}

describe("the loop in the real shop", () => {
  it("orders from both suppliers, stores, takes, lets some spoil and throws it away", () => {
    const game = inside();
    use(game, "orders");
    order(game, "harbour", { "harbour-mushrooms-2kg": 1, "harbour-napa-cabbage-1kg": 1 });
    order(game, "valley", { "valley-mushrooms-500g": 1 });
    expect(game.snapshot().cashCents).toBe(4000 - 1700 - 325);
    must(game, close);

    until(game, arrivalOf(game, 0));
    use(game, "crate");
    receive(game, "order-1");
    for (const [lotId, grams, shelf] of [
      ["order-1/harbour-mushrooms-2kg", 2000, "top"],
      ["order-1/harbour-napa-cabbage-1kg", 1000, "lower"],
    ] as const) {
      use(game, "crate");
      takeFrom(game, "crate", lotId, grams);
      use(game, "fridge");
      must(game, { type: "put", to: shelf });
      balanced(game);
    }

    must(game, close);
    until(game, arrivalOf(game, 1));
    use(game, "crate");
    receive(game, "order-2");
    takeFrom(game, "crate", "order-2/valley-mushrooms-500g", 500);
    must(game, close);
    while (conditionOf(game.snapshot().hands!) !== "Spoiled") game.tick(0.5);
    // What stayed cold is still good.
    expect(game.snapshot().fridge.shelves.map(({ contents }) => conditionOf(contents[0]))).toEqual([
      "Fresh",
      "Fresh",
    ]);
    use(game, "bin");
    must(game, { type: "put", to: "bin" });
    expect(
      game.dispatch({ type: "take", from: "bin", lotId: "order-2/valley-mushrooms-500g", grams: 1 }),
    ).toEqual(no("notFound"));
    expect(balanced(game)).toMatchObject({
      receivedGrams: 3500,
      storedGrams: 3000,
      carriedGrams: 0,
      binnedGrams: 500,
      spentCents: 2025,
      cashCents: 1975,
    });
  });

  it("leaves what the fridge cannot hold in the crate, ageing at room temperature", () => {
    const game = inside();
    use(game, "orders");
    order(game, "valley", { "valley-mushrooms-2kg": 3, "valley-napa-cabbage-1kg": 1 });
    must(game, close);
    until(game, arrivalOf(game, 0));
    use(game, "crate");
    receive(game, "order-1");
    for (const shelf of ["top", "lower"]) {
      use(game, "crate");
      takeFrom(game, "crate", "order-1/valley-mushrooms-2kg", 3000);
      use(game, "fridge");
      must(game, { type: "put", to: shelf });
    }
    use(game, "crate");
    takeFrom(game, "crate", "order-1/valley-napa-cabbage-1kg", 1000);
    use(game, "fridge");
    for (const to of ["top", "lower"]) expect(game.dispatch({ type: "put", to })).toEqual(no("noRoom"));
    use(game, "crate");
    must(game, { type: "put", to: "crate" });
    must(game, close);
    // Long enough for the fridge to be cold again after standing open.
    until(game, game.clock.now + 60);

    const wear = () => {
      const { crate, fridge } = game.snapshot();
      return [crate.contents[0].wear, fridge.shelves[0].contents[0].wear];
    };
    const [out, cold] = wear();
    until(game, game.clock.now + 100);
    expect(wear()).toEqual([out + 1000, cold + 100]);
    expect(balanced(game)).toMatchObject({ receivedGrams: 7000, storedGrams: 7000 });
  });

  it("keeps the crate and what is on its way while the shopkeeper is out", () => {
    const game = inside();
    use(game, "orders");
    order(game, "harbour", { "harbour-mushrooms-500g": 1 });
    order(game, "valley", { "valley-mushrooms-500g": 1 });
    must(game, close);
    until(game, arrivalOf(game, 0));
    use(game, "crate");
    receive(game, "order-1");
    must(game, close);
    const left = game.snapshot();

    approach(game, "exit");
    play(game, 5 * 60);
    interact(game);
    arrive(game);
    expect(game.snapshot().scene).toBe("street");
    until(game, left.now + 60);
    interact(game);
    arrive(game);

    const back = game.snapshot();
    expect(back.scene).toBe("shop");
    expect(back.now).toBeGreaterThanOrEqual(left.now + 60);
    expect(back.orders).toEqual(left.orders);
    const [before, after] = [left.crate.contents[0], back.crate.contents[0]];
    expect([after.lot, after.grams]).toEqual([before.lot, before.grams]);
    expect(after.wear - before.wear).toBe((back.now - left.now) * 10);
  });

  it("has nothing more to do once the cash is spent and the food is gone", () => {
    const game = inside();
    use(game, "orders");
    order(game, "harbour", { "harbour-mushrooms-2kg": 2, "harbour-napa-cabbage-1kg": 4 });
    expect(game.snapshot().cashCents).toBe(0);
    must(game, close);
    until(game, arrivalOf(game, 0));
    use(game, "crate");
    receive(game, "order-1");
    for (const [lotId, grams] of [
      ["order-1/harbour-mushrooms-2kg", 4000],
      ["order-1/harbour-napa-cabbage-1kg", 4000],
    ] as const) {
      use(game, "crate");
      takeFrom(game, "crate", lotId, grams);
      use(game, "bin");
      must(game, { type: "put", to: "bin" });
    }
    use(game, "orders");
    for (const supplier of suppliers) {
      for (const { id } of supplier.offers) {
        const basket = { [id]: 1 };
        expect(game.dispatch({ type: "placeOrder", supplierId: supplier.id, basket })).toEqual(
          no("tooExpensive"),
        );
      }
    }
    expect(game.dispatch({ type: "waitForDelivery" })).toEqual(no("nothingComing"));
    expect(balanced(game)).toMatchObject({ receivedGrams: 8000, binnedGrams: 8000, cashCents: 0 });
  });
});
