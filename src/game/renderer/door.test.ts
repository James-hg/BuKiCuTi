import { Container, type Graphics } from "pixi.js";
import { describe, expect, it } from "vitest";
import { shop, street } from "../content/scenes";
import { toCell } from "../world/grid";
import { isWalkable } from "../world/path";
import { loadFakeArt } from "./art.fake";
import {
  createDoorGlow,
  createGlow,
  doorMiddle,
  doorOutline,
  FLASH_SECONDS,
  FRIDGE_FRAME,
  FRIDGE_VIEW,
  isDoorHit,
  isFridgeHit,
} from "./door";
import { raised } from "./ink";
import { EXIT_FRAME } from "./kitchen";
import { project, unproject } from "./projection";
import { DOOR_FRAME } from "./restaurant";
import { drawShop } from "./shop";
import { addToStreet, drawStreet } from "./street";

loadFakeArt();

const door = street.sites[0].cell;
/** A point on the storefront wall, by distance along it and height in px. */
const onWall = (along: number, height: number) => raised(along, door.y + 1, height);

describe("the door's outline", () => {
  it("is the painted frame on the wall line", () => {
    const corners = [
      onWall(8.08, 0),
      onWall(8.92, 0),
      onWall(8.92, 84),
      onWall(8.08, 84),
    ];
    doorOutline(door).forEach((point, i) => {
      expect(point.x).toBeCloseTo(corners[i].x);
      expect(point.y).toBeCloseTo(corners[i].y);
    });
  });

  it.each([
    ["the middle", 8.5, 42],
    ["just inside the left edge", 8.09, 42],
    ["just inside the right edge", 8.91, 42],
    ["just under the top", 8.5, 83],
    ["just above the step", 8.5, 1],
  ])("takes a tap on %s", (_, along, height) => {
    expect(isDoorHit(door, onWall(along, height))).toBe(true);
  });

  it.each([
    ["left of it", 8.07, 42],
    ["right of it", 8.93, 42],
    ["above it", 8.5, 85],
    ["below it", 8.5, -1],
  ])("leaves a tap just %s as ground", (_, along, height) => {
    expect(isDoorHit(door, onWall(along, height))).toBe(false);
  });
});

describe("createDoorGlow", () => {
  function glow() {
    const made = createDoorGlow(door);
    const part = (label: string) => made.art.getChildByLabel(label) as Graphics;
    return { ...made, outline: part("outline"), fill: part("flash") };
  }

  const play = (made: { tick(seconds: number): void }, seconds: number) => {
    for (let i = 0; i < Math.round(seconds * 60); i++) made.tick(1 / 60);
  };

  it("starts dark", () => {
    const { outline, fill } = glow();
    expect([outline.visible, fill.visible]).toEqual([false, false]);
  });

  it("shows a steady outline only while ready", () => {
    const made = glow();
    made.setReady(true);
    play(made, 2);
    expect([made.outline.visible, made.outline.alpha]).toEqual([true, 1]);
    expect(made.fill.visible).toBe(false);
    made.setReady(false);
    expect(made.outline.visible).toBe(false);
  });

  it("flashes once, fading steadily, then goes dark", () => {
    const made = glow();
    made.flash();
    const alphas = [made.fill.alpha];
    for (let i = 1; i < FLASH_SECONDS * 60; i++) {
      made.tick(1 / 60);
      expect(made.fill.visible).toBe(true);
      alphas.push(made.fill.alpha);
    }
    expect(alphas[0]).toBe(1);
    expect(alphas).toEqual([...alphas].sort((a, b) => b - a));
    play(made, 0.5);
    expect(made.fill.visible).toBe(false);
  });

  it("restarts a flash already running", () => {
    const made = glow();
    made.flash();
    play(made, FLASH_SECONDS * 0.8);
    made.flash();
    expect(made.fill.alpha).toBe(1);
    play(made, FLASH_SECONDS * 0.8);
    expect(made.fill.visible).toBe(true);
    play(made, FLASH_SECONDS * 0.4);
    expect(made.fill.visible).toBe(false);
  });

  it.each([0, -1, NaN, Infinity])("ignores a tick of %s seconds", (seconds) => {
    const made = glow();
    made.flash();
    made.tick(0.1);
    const alpha = made.fill.alpha;
    made.tick(seconds);
    expect([made.fill.visible, made.fill.alpha]).toEqual([true, alpha]);
  });

  it("sorts over the door's wall and behind someone on the mat", () => {
    const art = drawStreet(street);
    const figure = new Container({ label: "figure" });
    figure.zIndex = project({ x: 8.5, y: 7.5 }).y;
    const made = createDoorGlow(door);
    addToStreet(art, made.art);
    addToStreet(art, figure);
    const props = art.getChildByLabel("props")!;
    props.sortChildren();

    const order = props.children.map((child) => child.label);
    // The door is painted on the restaurant's strip from x 48 to 96.
    const wall = order.indexOf("building-1");
    expect(order.indexOf(made.art.label)).toBeGreaterThan(wall);
    expect(order.indexOf(made.art.label)).toBeLessThan(order.indexOf("figure"));
    // The see-through effect fades every "building-" prop.
    expect(made.art.label.startsWith("building-")).toBe(false);
  });
});

describe("createGlow", () => {
  const triangle = [
    { x: 0, y: 10 },
    { x: 40, y: 10 },
    { x: 20, y: 50 },
  ];

  it("sorts just over the lowest point of its shape, unless told", () => {
    expect(createGlow(triangle).art.zIndex).toBe(51);
    expect(createGlow(triangle, 7).art.zIndex).toBe(7);
  });

  it("lights the whole shape in a flash", () => {
    const { art, flash } = createGlow(triangle);
    flash();
    const fill = art.getChildByLabel("flash") as Graphics;
    expect(fill.visible).toBe(true);
    expect(fill.containsPoint({ x: 20, y: 30 })).toBe(true);
    expect(fill.containsPoint({ x: 2, y: 45 })).toBe(false);
  });
});

const exit = shop.sites.find(({ id }) => id === "exit")!.cell;
/** A point on the inside door's front, by distance along it and height in px. */
const onExit = (along: number, height: number) =>
  raised(along, exit.y + 0.96, height);

describe("the street door with a frame spelled out", () => {
  it.each([
    ["its own frame", DOOR_FRAME],
    ["front given as 1", { ...DOOR_FRAME, front: 1 }],
  ])("is the same outline as before, from %s", (_, frame) => {
    expect(doorOutline(door, frame)).toEqual(doorOutline(door));
  });

  it("keeps its glow where it was, just over the door's wall piece", () => {
    expect(createDoorGlow(door).art.zIndex).toBe(project({ x: 8.5, y: 6.5 }).y + 1);
  });

  it("has its middle halfway up the frame", () => {
    const middle = onWall(8.5, 42);
    expect(doorMiddle(door).x).toBeCloseTo(middle.x);
    expect(doorMiddle(door).y).toBeCloseTo(middle.y);
  });
});

describe("the inside door", () => {
  const art = drawShop(shop);
  const painted = art.getChildByLabel("props")!.getChildByLabel("exit") as Graphics;
  const hit = (along: number, height: number) =>
    isDoorHit(exit, onExit(along, height), EXIT_FRAME);

  it("is outlined on its painted front", () => {
    const corners = [
      onExit(2.25, 0),
      onExit(2.95, 0),
      onExit(2.95, 72),
      onExit(2.25, 72),
    ];
    doorOutline(exit, EXIT_FRAME).forEach((point, i) => {
      expect(point.x).toBeCloseTo(corners[i].x);
      expect(point.y).toBeCloseTo(corners[i].y);
    });
  });

  it.each([2.27, 2.45, 2.6, 2.75, 2.93])(
    "takes taps on the paint %s tiles along, at any height",
    (along) => {
      for (const height of [2, 20, 36, 55, 70]) {
        expect(painted.containsPoint(onExit(along, height))).toBe(true);
        expect(hit(along, height)).toBe(true);
      }
    },
  );

  it.each([
    ["left of it", 2.23, 36],
    ["right of it", 2.97, 36],
    ["above it", 2.6, 73],
    ["below it", 2.6, -1],
  ])("leaves a tap just %s as ground", (_, along, height) => {
    expect(hit(along, height)).toBe(false);
  });

  it("matches the art's left side and top, within its own lid and side", () => {
    const bounds = painted.getLocalBounds();
    const outline = doorOutline(exit, EXIT_FRAME);
    expect(bounds.minX).toBeGreaterThan(outline[0].x - 5);
    expect(bounds.minX).toBeLessThanOrEqual(outline[0].x);
    expect(bounds.minY).toBeGreaterThan(outline[3].y - 5);
    expect(bounds.maxY).toBeLessThan(outline[1].y + 5);
  });

  it("draws its glow straight over the door", () => {
    const glow = createDoorGlow(exit, EXIT_FRAME);
    addToStreet(art, glow.art);
    const props = art.getChildByLabel("props")!;
    props.sortChildren();
    const order = props.children.map((child) => child.label);
    expect(order.indexOf("door-glow")).toBe(order.indexOf("exit") + 1);
  });
});

const fridge = shop.sites.find(({ id }) => id === "fridge")!;

describe("the fridge", () => {
  const { x, y } = fridge.cell;
  const hit = (px: { x: number; y: number }) => isFridgeHit(fridge.cell, px);

  it.each([
    ["the front", raised(x + 0.5, y + 0.95, 40)],
    ["the foot of the front", raised(x + 0.5, y + 0.95, 1)],
    ["the front's left edge", raised(x + 0.06, y + 0.95, 40)],
    ["the front's right edge", raised(x + 0.94, y + 0.95, 40)],
    ["the east side", raised(x + 0.95, y + 0.3, 40)],
    ["the back of the east side", raised(x + 0.95, y - 0.29, 40)],
    ["the top", raised(x + 0.5, y + 0.3, 80)],
    ["the back of the top", raised(x + 0.5, y - 0.29, 80)],
  ])("takes a tap on %s", (_, px) => {
    expect(hit(px)).toBe(true);
  });

  it.each([
    ["left of the front", raised(x + 0.04, y + 0.95, 40)],
    ["below the front", raised(x + 0.5, y + 0.95, -1)],
    ["below the east side", raised(x + 0.95, y + 0.3, -1)],
    ["behind the east side", raised(x + 0.95, y - 0.31, 40)],
    ["behind the top", raised(x + 0.5, y - 0.31, 80)],
  ])("leaves a tap just %s", (_, px) => {
    expect(hit(px)).toBe(false);
  });

  it("leaves taps on the counter beside it to the ground, which is blocked", () => {
    for (const along of [6.5, 7, 7.5, 7.9]) {
      for (const height of [2, 15, 30]) {
        const px = raised(along, 2, height);
        expect(hit(px)).toBe(false);
        expect(isWalkable(shop, toCell(unproject(px)))).toBe(false);
      }
    }
  });

  it("lights up in front of its art and behind whoever stands at it", () => {
    const art = drawShop(shop);
    const glow = createDoorGlow(fridge.cell, FRIDGE_FRAME);
    const figure = new Container({ label: "figure" });
    figure.zIndex = project({ x: x + 0.5, y: y + 1.5 }).y;
    addToStreet(art, glow.art);
    addToStreet(art, figure);
    const props = art.getChildByLabel("props")!;
    props.sortChildren();
    const painted = props.children.filter(({ label }) => label.includes("fridge"));
    expect(painted.length).toBeGreaterThan(0);
    const order = props.children.indexOf(glow.art);
    for (const piece of painted) {
      expect(props.children.indexOf(piece)).toBeLessThan(order);
    }
    expect(order).toBeLessThan(props.children.indexOf(figure));
  });

  it("is kept in view whole, with whoever stands at it", () => {
    const { left, top, right, bottom } = FRIDGE_VIEW;
    const feet = project({ x: x + 0.5, y: y + 1.5 });
    for (const px of [
      { x: 270.5, y: 180 }, // Outer edge of the swung west door.
      raised(x + 0.95, y - 0.3), // Back corner, at floor level.
      ...doorOutline(fridge.cell, FRIDGE_FRAME),
      raised(x + 0.95, y - 0.3, 80),
      raised(x + 0.05, y - 0.3, 80),
      feet,
      { x: feet.x, y: feet.y - 62 },
    ]) {
      expect(px.x).toBeGreaterThanOrEqual(left);
      expect(px.x).toBeLessThanOrEqual(right);
      expect(px.y).toBeGreaterThanOrEqual(top);
      expect(px.y).toBeLessThanOrEqual(bottom);
    }
  });
});
