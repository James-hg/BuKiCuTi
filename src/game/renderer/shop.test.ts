import type { Container, Graphics } from "pixi.js";
import { describe, expect, it } from "vitest";
import { shop, shopCounter, shopIsland, shopTable, type Footprint } from "../content/scenes";
import { cellCenter, toCell } from "../world/grid";
import { isWalkable } from "../world/path";
import type { Cell, Point } from "../types";
import { ACTOR_BODY, drawActor, placeActor } from "./actor";
import { loadFakeArt } from "./art.fake";
import { project, unproject } from "./projection";
import { drawShop } from "./shop";

// The shopkeeper is a sprite.
loadFakeArt();

const art = drawShop(shop);
const layer = (label: string) => art.getChildByLabel(label) as Container;
const props = layer("props").children as Graphics[];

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

describe("drawShop", () => {
  it("keeps flat terrain apart from sortable props", () => {
    expect(art.label).toBe("shop");
    expect(art.children.map((child) => child.label)).toEqual(["terrain", "props"]);
    expect(layer("props").sortableChildren).toBe(true);
  });

  it("gives every prop its own label, the two interactive ones by name", () => {
    const labels = props.map((prop) => prop.label);
    expect(new Set(labels).size).toBe(labels.length);
    expect(labels).toContain("fridge");
    expect(labels).toContain("exit");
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

  it("keeps the walls within 90 px of the floor", () => {
    const north = project({ x: 0, y: 0 });
    expect(layer("terrain").getLocalBounds().minY).toBeGreaterThanOrEqual(north.y - 90);
  });

  it("never covers the shopkeeper's chest or head on an open cell", () => {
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

  it("draws every prop on the correct side of a figure beside it", () => {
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
});
