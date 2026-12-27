import { Container } from "pixi.js";
import { describe, expect, it } from "vitest";
import { shop, shopSpots } from "../content/scenes";
import { cellCenter } from "../world/grid";
import type { Point } from "../types";
import { loadFakeArt } from "./art.fake";
import { createDoorGlow, doorOutline, FRIDGE_FRAME, isDoorHit, isFridgeHit } from "./door";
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

describe("a spot's outline", () => {
  it.each([
    ["orders", 0.08, 0.71, 5.94, 36],
    ["crate", 4.08, 4.92, 7.92, 10],
    ["bin", 9.25, 9.75, 4.73, 42],
  ] as const)("traces the south face of %s", (id, west, east, south, height) => {
    const corners = [at(west, south), at(east, south), at(east, south, height), at(west, south, height)];
    doorOutline(shopSpots[id].cell, SPOT_ART[id].frame).forEach((point, i) => {
      expect(point.x).toBeCloseTo(corners[i].x);
      expect(point.y).toBeCloseTo(corners[i].y);
    });
  });

  it.each([false, true])("lights up over its art and clear of whoever stands at it, boxes: %s", (full) => {
    for (const [id, label] of [["orders", "desk"], ["crate", "crate"], ["bin", "bin"]] as const) {
      const art = drawShop(shop);
      setCrateFull(art, full);
      const { cell, approach } = shopSpots[id];
      const { frame } = SPOT_ART[id];
      const glow = createDoorGlow(cell, frame);
      const figure = new Container({ label: "figure" });
      const feet = project(cellCenter(approach));
      figure.zIndex = feet.y;
      addToStreet(art, glow.art);
      addToStreet(art, figure);
      const props = art.getChildByLabel("props")!;
      props.sortChildren();
      const order = props.children.map((child) => child.label);
      expect(order.indexOf("door-glow")).toBeGreaterThan(order.indexOf(label));
      // Drawn after the figure or not, it stays off them: the figure is 28 px wide.
      const outline = doorOutline(cell, frame);
      const clear =
        figure.zIndex > glow.art.zIndex ||
        outline.every(({ x }) => Math.abs(x - feet.x) > 14 + 3);
      expect([id, clear]).toEqual([id, true]);
    }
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
      const { frame, view } = SPOT_ART[id];
      expect([SPOT_ART[id], frame, view].every((part) => Object.isFrozen(part))).toBe(true);
    }
  });
});
