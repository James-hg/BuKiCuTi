import type { Container } from "pixi.js";
import { afterEach, describe, expect, it } from "vitest";
import { AT, STRIDE, TYPE } from "../../../tools/art/scene.js";
import { shopModel } from "../../../tools/art/shop.js";
import { shop, shopCounter, shopIsland, shopTable, street, type Footprint } from "../content/scenes";
import { cellCenter, toCell } from "../world/grid";
import { isWalkable } from "../world/path";
import type { Cell, Point } from "../types";
import { ACTOR_BODY, drawActor, placeActor } from "./actor";
import { loadFakeArt } from "./art.fake";
import { raised } from "./ink";
import { PIECES, type FridgePiece, type Piece } from "./kitchen";
import { project, unproject } from "./projection";
import { drawShop, setFridgeOpen } from "./shop";

// The room and the shopkeeper are sprites.
loadFakeArt();

const art = drawShop(shop);
const layer = (label: string) => art.getChildByLabel(label) as Container;
const props = layer("props").children as Piece[];

const fridge = layer("props").getChildByLabel("fridge") as FridgePiece;

const blocked = new Set(shop.blocked.map(({ x, y }) => `${x},${y}`));
const walkable: Cell[] = [];
for (let x = 0; x < shop.size.width; x++) {
  for (let y = 0; y < shop.size.height; y++) {
    if (isWalkable(shop, { x, y })) walkable.push({ x, y });
  }
}

/** The ground a prop belongs to: a furniture footprint or the door's cell. */
function footprintOf(prop: Container): Footprint {
  const { x, y } = toCell(unproject(prop.position));
  const exit = { x0: 2, x1: 2, y0: 7, y1: 7 };
  return [shopTable, shopIsland, shopCounter, exit].find(
    (area) => x >= area.x0 && x <= area.x1 && y >= area.y0 && y <= area.y1,
  )!;
}

/** Props drawn after a shopkeeper on `cell` that paint over one of `points`. */
function covering(cell: Cell, points: readonly Point[]): string[] {
  const actor = drawActor();
  placeActor(actor, cellCenter(cell));
  return props
    .filter(
      (prop) =>
        prop.zIndex >= actor.zIndex &&
        points.some((point) =>
          prop.containsPoint({ x: actor.x + point.x, y: actor.y + point.y }),
        ),
    )
    .map((prop) => prop.label);
}

afterEach(() => setFridgeOpen(art, false));

describe("drawShop", () => {
  it("keeps flat terrain apart from sortable props", () => {
    expect(art.label).toBe("shop");
    expect(art.children.map((child) => child.label)).toEqual(["terrain", "props"]);
    expect(layer("props").sortableChildren).toBe(true);
  });

  it("gives every prop its own label", () => {
    const labels = props.map((prop) => prop.label).sort();
    expect(labels).toEqual(["counter", "exit", "fridge", "island", "table"]);
  });

  it("orders props by projected foot y, then by id", () => {
    const order = props.map((prop) => [prop.zIndex, prop.label] as const);
    const expected = [...order].sort(
      ([ay, a], [by, b]) => ay - by || a.localeCompare(b),
    );
    expect(order).toEqual(expected);
  });

  it("stands every raised prop on a blocked cell", () => {
    for (const prop of props) {
      const { x, y } = toCell(unproject(prop.position));
      expect([prop.label, blocked.has(`${x},${y}`)]).toEqual([prop.label, true]);
      expect(prop.zIndex).toBe(prop.position.y);
      // The pivot cancels the position, so the art is where it was drawn.
      expect([prop.pivot.x, prop.pivot.y]).toEqual([prop.position.x, prop.position.y]);
    }
  });

  it.each([false, true])("never covers the shopkeeper's chest or head on an open cell, fridge open: %s", (open) => {
    setFridgeOpen(art, open);
    const upper = ACTOR_BODY.filter((point) => point.y <= -39);
    expect(upper.length).toBeGreaterThan(0);
    const hidden = walkable.flatMap((cell) =>
      covering(cell, upper).map((label) => `${label} at ${cell.x},${cell.y}`),
    );
    expect(walkable).toHaveLength(59);
    expect(hidden).toEqual([]);
    // Guard against a vacuous pass: some furniture does stand over some legs.
    expect(walkable.some((cell) => covering(cell, ACTOR_BODY).length)).toBe(true);
  });

  it.each([false, true])("draws every prop on the correct side of a figure beside it, fridge open: %s", (open) => {
    setFridgeOpen(art, open);
    const body = [-14, 0, 14].flatMap((x) => [2, 20, 40, 58].map((up) => ({ x, y: -up })));
    const wrong: string[] = [];
    for (const cell of walkable) {
      const feet = project(cellCenter(cell));
      for (const prop of props) {
        const over = body.some((point) =>
          prop.containsPoint({ x: feet.x + point.x, y: feet.y + point.y }),
        );
        if (!over) continue;
        // East or south of a footprint is nearer the camera than it.
        const area = footprintOf(prop);
        const behindActor = cell.x > area.x1 || cell.y > area.y1;
        const ok = behindActor ? prop.zIndex < feet.y : prop.zIndex > feet.y;
        if (!ok) wrong.push(`${prop.label} vs cell ${cell.x},${cell.y}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it.each(["exit", "fridge"] as const)("throws without the %s site", (id) => {
    const without = { ...shop, sites: shop.sites.filter((site) => site.id !== id) };
    expect(() => drawShop(without)).toThrow(id);
  });

  it("throws for a scene it has no pictures of", () => {
    expect(() => drawShop(street)).toThrow("No shop art");
  });
});

describe("setFridgeOpen", () => {
  const showing = () =>
    fridge.children.filter((picture) => picture.visible).map((picture) => picture.label);

  it("starts shut", () => {
    const fresh = drawShop(shop).getChildByLabel("props")!.getChildByLabel("fridge")!;
    expect(fresh.children.map(({ label, visible }) => [label, visible])).toEqual([
      ["fridge", true],
      ["fridge-open", false],
    ]);
  });

  it("shows exactly one picture, both ways and when repeated", () => {
    for (const open of [true, true, false, false, true, false]) {
      setFridgeOpen(art, open);
      expect(showing()).toEqual([open ? "fridge-open" : "fridge"]);
    }
  });

  it("takes hits on the doors only while they are out", () => {
    const door = raised(8, 2.3, 60);
    expect(fridge.containsPoint(door)).toBe(false);
    setFridgeOpen(art, true);
    expect(fridge.containsPoint(door)).toBe(true);
  });
});

type Extent = { low: number[]; high: number[] };

/** The world box around one of the art tool's primitives. */
function extentOf(primitive: number[]): Extent {
  const [x, y, z, w] = primitive.slice(4, 8);
  const [a, b, c, radius] = primitive.slice(8, 12);
  // The turned axes, one row per world axis.
  const rows = [
    [1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y)],
    [2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)],
    [2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)],
  ];
  const reach = rows.map(([i, j, k]) => {
    if (primitive[AT.type] === TYPE.box) return Math.abs(i) * a + Math.abs(j) * b + Math.abs(k) * c + radius;
    if (primitive[AT.type] === TYPE.cylinder) return Math.max(a, b) * Math.hypot(i, j) + Math.abs(k) * c;
    return Math.hypot(i * a, j * b, k * c);
  });
  return {
    low: reach.map((r, i) => primitive[i] - r),
    high: reach.map((r, i) => primitive[i] + r),
  };
}

/** The world box around one piece of the room as the art tool models it. */
function modelled(name: string): Extent {
  const { scene, pieces } = shopModel(name === "fridge-open");
  const [start, end] = (pieces as Record<string, number[]>)[name];
  const parts = (scene.primitives as unknown as number[][])
    .slice(start, end)
    .filter((primitive) => primitive[AT.type] !== TYPE.group);
  expect(parts.every((primitive) => primitive.length === STRIDE)).toBe(true);
  const extents = parts.map(extentOf);
  return {
    low: [0, 1, 2].map((i) => Math.min(...extents.map(({ low }) => low[i]))),
    high: [0, 1, 2].map((i) => Math.max(...extents.map(({ high }) => high[i]))),
  };
}

/** Projected px per unit of the models' height. */
const PX_PER_UNIT = 48 * Math.sqrt(1.5);

describe("the art tool's room", () => {
  it.each(Object.keys(PIECES) as (keyof typeof PIECES)[])("keeps %s inside the outline that takes its hits", (name) => {
    const { low, high } = modelled(name);
    const { x0, x1, y0, y1, height } = PIECES[name];
    expect(low[0]).toBeGreaterThanOrEqual(x0);
    expect(high[0]).toBeLessThanOrEqual(x1);
    expect(low[1]).toBeGreaterThanOrEqual(y0);
    expect(high[1]).toBeLessThanOrEqual(y1);
    // Slanted stool legs end a hair under the floor.
    expect(low[2]).toBeGreaterThanOrEqual(-0.01);
    expect(high[2] * PX_PER_UNIT).toBeLessThanOrEqual(height + 0.01);
  });

  it("keeps the walls within 80 px of the floor", () => {
    expect(modelled("shop-room").high[2] * PX_PER_UNIT).toBeLessThanOrEqual(80);
  });
});
