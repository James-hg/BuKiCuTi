import type { Container, Sprite } from "pixi.js";
import { describe, expect, it } from "vitest";
import table from "../../../public/art/sprites.json";
import { street } from "../content/scenes";
import { cellCenter } from "../world/grid";
import type { Cell, Point } from "../types";
import { loadFakeArt } from "./art.fake";
import { raised } from "./ink";
import { project } from "./projection";
import type { RestaurantStrip } from "./restaurant";
import { drawStreet } from "./street";

loadFakeArt();
const art = drawStreet(street);
const layer = (label: string) => art.getChildByLabel(label) as Container;
const props = layer("props").children as Container[];
const strips = () =>
  props.filter((prop) => prop.label.startsWith("building-")) as RestaurantStrip[];
const strip = (k: number) => strips().find((s) => s.label === `building-${k}`)!;

/** A strip knows its outline. Other props are measured by their pictures. */
function covers(prop: Container, { x, y }: Point): boolean {
  return "containsPoint" in prop
    ? (prop as RestaurantStrip).containsPoint({ x, y })
    : prop.getLocalBounds().rectangle.contains(x, y);
}

const blocked = new Set(street.blocked.map(({ x, y }) => `${x},${y}`));
const walkable: Cell[] = [];
for (let x = 0; x < street.size.width; x++) {
  for (let y = 0; y < street.size.height; y++) {
    if (!blocked.has(`${x},${y}`)) walkable.push({ x, y });
  }
}

/** Sample points over the body of a character standing at `feet`. */
function body(feet: Point): Point[] {
  return [-14, 0, 14].flatMap((dx) =>
    [2, 20, 40, 58].map((up) => ({ x: feet.x + dx, y: feet.y - up })),
  );
}

describe("drawStreet", () => {
  it("keeps flat terrain apart from sortable props", () => {
    expect(art.children.map((child) => child.label)).toEqual(["terrain", "props"]);
    expect(layer("props").sortableChildren).toBe(true);
  });

  it("orders props by projected foot y, then by id", () => {
    const order = props.map((prop) => [prop.zIndex, prop.label] as const);
    const expected = [...order].sort(
      ([ay, a], [by, b]) => ay - by || a.localeCompare(b),
    );
    expect(order).toEqual(expected);
  });

  it("cuts the restaurant into twelve strips that join without gaps", () => {
    const pieces = strips()
      .map((piece) => ({ k: Number(piece.label.replace("building-", "")), piece }))
      .sort((a, b) => a.k - b.k);
    expect(pieces.map(({ k }) => k)).toEqual([-3, -2, -1, 0, 1, 2, 3, 4, 5, 6, 7, 8]);
    const [left, top, width, height] = table.sprites.restaurant.crop;
    let edge = left;
    for (const { k, piece } of pieces) {
      for (const sprite of piece.children as Sprite[]) {
        expect([sprite.x, sprite.y, sprite.width, sprite.height]).toEqual([k * 48, top, 48, height]);
      }
      expect(k * 48).toBe(edge);
      edge += 48;
    }
    expect(edge).toBe(left + width);
  });

  it("sorts each strip at the depth of the wall it shows", () => {
    const depths = [-3, -2, -1, 0, 1, 2, 3, 4, 5, 6, 7, 8].map((k) => strip(k).zIndex / 24);
    expect(depths).toEqual([12, 12, 13, 14, 15, 16, 17, 17, 16, 15, 14, 14]);
    // The door's strip shows the wall of the door's own cell.
    expect(strip(1).zIndex).toBe(project(cellCenter(street.sites[0].cell)).y);
  });

  it("hits a strip only inside both the building's outline and the strip", () => {
    // On the roof at x 120, which only strip 2 (96 to 144) may claim.
    const roof = raised(7.5, 5, 105);
    const claiming = strips().filter((piece) => piece.containsPoint(roof));
    expect(claiming.map((piece) => piece.label)).toEqual(["building-2"]);
  });

  it("misses the empty corners of its rectangle", () => {
    // Above the west end of the roof, and below the door.
    expect(strip(-2).containsPoint({ x: -90, y: 100 })).toBe(false);
    expect(strip(0).containsPoint({ x: 10, y: 420 })).toBe(false);
    expect(strip(0).containsPoint({ x: 10, y: 200 })).toBe(true);
    // Its blocked cells are under the outline.
    for (const cell of blocked) {
      const [x, y] = cell.split(",").map(Number);
      if (y < 3 || y > 6 || x < 5 || x > 10) continue;
      const at = project(cellCenter({ x, y }));
      expect(strips().some((piece) => piece.containsPoint(at))).toBe(true);
    }
  });

  it("draws every prop on the correct side of a character on any open cell", () => {
    const wrong: string[] = [];
    let covering = 0;
    let coveredBy = 0;
    for (const cell of walkable) {
      const feet = project(cellCenter(cell));
      // Past the restaurant's east or south wall means nearer the camera.
      const inFrontOfBuilding = cell.x > 10 || cell.y > 6;
      for (const prop of props) {
        if (!body(feet).some((point) => covers(prop, point))) continue;
        const behindActor =
          !prop.label.startsWith("building-") || inFrontOfBuilding;
        if (behindActor) coveredBy++;
        else covering++;
        const ok = behindActor ? prop.zIndex < feet.y : prop.zIndex > feet.y;
        if (!ok) wrong.push(`${prop.label} vs cell ${cell.x},${cell.y}`);
      }
    }
    expect(wrong).toEqual([]);
    // Guard against a vacuous pass: both kinds of overlap must occur.
    expect(covering).toBeGreaterThan(0);
    expect(coveredBy).toBeGreaterThan(0);
  });
});
