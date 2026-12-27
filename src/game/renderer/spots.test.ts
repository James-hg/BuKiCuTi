import { Container, Polygon, type Graphics } from "pixi.js";
import { describe, expect, it } from "vitest";
import figure from "../../../public/art/figure.json";
import table from "../../../public/art/sprites.json";
import { shop, shopSpots } from "../content/scenes";
import { cellCenter } from "../world/grid";
import type { Point } from "../types";
import { loadFakeArt } from "./art.fake";
import { createGlow, FRIDGE_FRAME, isDoorHit, isFridgeHit } from "./door";
import { raised } from "./ink";
import { EXIT_FRAME } from "./kitchen";
import { project } from "./projection";
import { drawShop, setCrateFull } from "./shop";
import { SPOT_ART } from "./spots";
import { addToStreet } from "./street";

loadFakeArt();

const ids = ["orders", "crate", "bin"] as const;
const at = (x: number, y: number, up = 0) => raised(x, y, up);

/** Points on the paint of each piece: its tops, south and east faces. */
const PAINT: Record<(typeof ids)[number], [string, Point][]> = {
  orders: [
    ["the desktop", at(0.4, 5.6, 36)],
    ["the desktop's back corner", at(0.11, 5.14, 36)],
    ["the south end of the desktop", at(0.4, 5.92, 35)],
    ["the drawers", at(0.7, 5.5, 28)],
    ["the foot of a front leg", at(0.66, 5.89, 2)],
    ["the foot of the near leg", at(0.12, 5.89, 2)],
    ["the telephone", at(0.3, 5.27, 43)],
  ],
  crate: [
    ["the deck", at(4.5, 7.5, 10)],
    ["the deck's east edge", at(4.9, 7.3, 9)],
    ["the pallet's south face", at(4.5, 7.91, 5)],
    ["the pallet's east face", at(4.91, 7.5, 5)],
    ["the top box", at(4.66, 7.68, 48)],
    ["the top box's south face", at(4.66, 7.82, 40)],
    ["the back west box", at(4.3, 7.3, 30)],
    ["the back east box", at(4.7, 7.3, 26)],
    ["the front west box", at(4.3, 7.72, 23)],
    ["the front east box's east face", at(4.87, 7.7, 20)],
  ],
  bin: [
    ["the lid", at(9.5, 4.5, 44)],
    ["the lid's edge", at(9.76, 4.5, 39)],
    ["the south face", at(9.5, 4.72, 20)],
    ["the east face", at(9.74, 4.5, 20)],
    ["the foot", at(9.5, 4.72, 1)],
    ["the pedal", at(9.5, 4.79, 2)],
  ],
};

/** Floor or air a few px off each piece. */
const BESIDE: Record<(typeof ids)[number], [string, Point][]> = {
  orders: [
    ["left of the desk", { x: at(0.08, 5.94).x - 3, y: at(0.08, 5.94, 20).y }],
    ["right of the desk", { x: at(0.71, 5.06).x + 3, y: at(0.71, 5.06, 20).y }],
    ["above the telephone", { x: at(0.19, 5.11, 45).x, y: at(0.19, 5.11, 45).y - 3 }],
    ["above the desktop, away from the telephone", at(0.2, 5.8, 50)],
    ["below the desk", { x: at(0.71, 5.94).x, y: at(0.71, 5.94).y + 3 }],
  ],
  crate: [
    ["left of the pallet", { x: at(4.08, 7.92).x - 3, y: at(4.08, 7.92, 5).y }],
    ["right of the pallet", { x: at(4.92, 7.08).x + 3, y: at(4.92, 7.08, 5).y }],
    ["above the top box", { x: at(4.5, 7.53, 49).x, y: at(4.5, 7.53, 49).y - 3 }],
    ["below the pallet", { x: at(4.92, 7.92).x, y: at(4.92, 7.92).y + 3 }],
  ],
  bin: [
    ["left of the bin", { x: at(9.23, 4.75).x - 3, y: at(9.23, 4.75, 20).y }],
    ["right of the bin", { x: at(9.77, 4.25).x + 3, y: at(9.77, 4.25, 20).y }],
    ["above the lid", { x: at(9.23, 4.25, 45).x, y: at(9.23, 4.25, 45).y - 3 }],
    ["below the pedal", { x: at(9.6, 4.8).x, y: at(9.6, 4.8).y + 4 }],
  ],
};

const cases = <T>(table: Record<(typeof ids)[number], [string, T][]>) =>
  ids.flatMap((id) => table[id].map(([where, value]) => [id, where, value] as const));

const exit = shop.sites.find((site) => site.id === "exit")!;
const fridge = shop.sites.find((site) => site.id === "fridge")!;

/** Every projected px of the room, one in each direction. */
function* everyPixel(): Generator<Point> {
  for (let y = -80; y <= 432; y++) {
    for (let x = -384; x <= 480; x++) yield { x: x + 0.5, y: y + 0.5 };
  }
}

describe("tapping a spot", () => {
  it.each(cases(PAINT))("takes a tap on %s: %s", (id, _, px) => {
    expect(SPOT_ART[id].isHit(px)).toBe(true);
  });

  it.each(cases(BESIDE))("leaves %s alone just %s", (id, _, px) => {
    expect(SPOT_ART[id].isHit(px)).toBe(false);
  });

  it("never takes one tap for two things", () => {
    const shared = new Set<string>();
    for (const px of everyPixel()) {
      const hits = [
        ...ids.filter((id) => SPOT_ART[id].isHit(px)),
        ...(isDoorHit(exit.cell, px, EXIT_FRAME) ? ["exit"] : []),
        ...(isFridgeHit(fridge.cell, px) ? ["fridge"] : []),
      ];
      if (hits.length > 1) shared.add(hits.join(" and "));
    }
    expect([...shared]).toEqual([]);
  });
});

/** The main box of each piece: without the telephone, the boxes or the pedal. */
const MAIN = {
  orders: { x: [0.08, 0.71], y: [5.06, 5.94], height: 38 },
  crate: { x: [4.08, 4.92], y: [7.08, 7.92], height: 10 },
  bin: { x: [9.23, 9.77], y: [4.25, 4.75], height: 45 },
} as const;

const boxCorners = (id: (typeof ids)[number]) => {
  const { x, y, height } = MAIN[id];
  return x.flatMap((west) => y.flatMap((north) => [at(west, north), at(west, north, height)]));
};

const shapeOf = (points: readonly Point[]) => new Polygon(points.flatMap(({ x, y }) => [x, y]));

/** Every px of the painted shopkeeper, from their feet. */
const PAINTED = figure.flatMap((row, y) =>
  [...row].flatMap((mark, x) =>
    mark === "#" ? [{ x: table.sprites.actor.crop[0] + x + 0.5, y: table.sprites.actor.crop[1] + y + 0.5 }] : [],
  ),
);
/** How far the outline's widest stroke reaches from its path. */
const STROKE = 3;
const AROUND = [
  [0, 0],
  [STROKE, 0],
  [-STROKE, 0],
  [0, STROKE],
  [0, -STROKE],
] as const;

describe("a spot's outline", () => {
  it.each(ids)("goes round the whole main box of %s, and no further", (id) => {
    const corners = boxCorners(id);
    const { outline } = SPOT_ART[id];
    // Every turn of the outline is a corner of the box,
    for (const turn of outline) {
      expect(corners.some(({ x, y }) => Math.hypot(x - turn.x, y - turn.y) < 0.001)).toBe(true);
    }
    // and no corner is left outside it.
    const middle = {
      x: corners.reduce((sum, { x }) => sum + x, 0) / corners.length,
      y: corners.reduce((sum, { y }) => sum + y, 0) / corners.length,
    };
    const shape = shapeOf(outline);
    for (const { x, y } of corners) {
      expect(shape.contains(x + (middle.x - x) * 0.01, y + (middle.y - y) * 0.01)).toBe(true);
    }
  });

  it.each([false, true])("lights up over its art and never across whoever stands at it, boxes: %s", (full) => {
    for (const [id, label] of [["orders", "desk"], ["crate", "crate"], ["bin", "bin"]] as const) {
      const art = drawShop(shop);
      setCrateFull(art, full);
      const glow = createGlow(SPOT_ART[id].outline);
      const standing = new Container({ label: "figure" });
      const feet = project(cellCenter(shopSpots[id].approach));
      standing.zIndex = feet.y;
      addToStreet(art, glow.art);
      addToStreet(art, standing);
      const props = art.getChildByLabel("props")!;
      props.sortChildren();
      const order = props.children.map((child) => child.label);
      expect(order.indexOf("door-glow")).toBeGreaterThan(order.indexOf(label));
      // Either the shopkeeper is drawn over it, or it keeps off their paint.
      const shape = shapeOf(SPOT_ART[id].outline);
      const under = order.indexOf("door-glow") < order.indexOf("figure");
      const across = PAINTED.some(({ x, y }) =>
        AROUND.some(([right, down]) => shape.contains(feet.x + x + right, feet.y + y + down)),
      );
      expect([id, under || !across]).toEqual([id, true]);
    }
  });

  it.each(ids)("is drawn along that path round %s, and not filled", (id) => {
    const { art, setReady } = createGlow(SPOT_ART[id].outline);
    setReady(true);
    const drawn = art.getChildByLabel("outline") as Graphics;
    const turns = SPOT_ART[id].outline;
    turns.forEach((turn, i) => {
      const next = turns[(i + 1) % turns.length];
      expect(drawn.containsPoint(turn)).toBe(true);
      expect(drawn.containsPoint({ x: (turn.x + next.x) / 2, y: (turn.y + next.y) / 2 })).toBe(true);
    });
    const middleX = turns.reduce((sum, { x }) => sum + x, 0) / turns.length;
    const middleY = turns.reduce((sum, { y }) => sum + y, 0) / turns.length;
    expect(drawn.containsPoint({ x: middleX, y: middleY })).toBe(false);
  });

  it("is nothing like the fridge's, which stays as it was", () => {
    expect(FRIDGE_FRAME).toEqual({ from: 0.05, to: 0.95, front: 0.95, height: 80 });
  });
});

describe("a spot's view", () => {
  it.each(ids)("holds all of %s and the shopkeeper standing at it", (id) => {
    const { left, top, right, bottom } = SPOT_ART[id].view;
    const feet = project(cellCenter(shopSpots[id].approach));
    const points = [
      ...PAINT[id].map(([, px]) => px),
      feet,
      { x: feet.x - 14, y: feet.y - 62 },
      { x: feet.x + 14, y: feet.y - 62 },
    ];
    for (const { x, y } of points) {
      expect(x).toBeGreaterThanOrEqual(left);
      expect(x).toBeLessThanOrEqual(right);
      expect(y).toBeGreaterThanOrEqual(top);
      expect(y).toBeLessThanOrEqual(bottom);
    }
    // Small enough to sit beside a panel on a phone at fit, 390 by 800.
    expect((right - left) * (342 / 904)).toBeLessThan(390 - 48);
    expect((bottom - top) * (342 / 904)).toBeLessThan(800 * 0.3 - 48);
  });

  it("cannot be changed", () => {
    expect(Object.isFrozen(SPOT_ART)).toBe(true);
    for (const id of ids) {
      const { outline, view } = SPOT_ART[id];
      expect([SPOT_ART[id], outline, view, ...outline].every((part) => Object.isFrozen(part))).toBe(true);
    }
  });
});
