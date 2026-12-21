import type { Container, Graphics } from "pixi.js";
import { describe, expect, it } from "vitest";
import { street } from "../content/scenes";
import { cellCenter } from "../world/grid";
import type { Cell, Point } from "../types";
import { project } from "./projection";
import { drawStreet } from "./street";

const art = drawStreet(street);
const layer = (label: string) => art.getChildByLabel(label) as Container;
const props = layer("props").children as Graphics[];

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

  it("builds the restaurant on exactly its blocked cells", () => {
    const cells = props
      .filter((prop) => prop.label.startsWith("building-"))
      .map((prop) => prop.label.replace("building-", "").replace("-", ","));
    expect(cells).toHaveLength(24);
    for (const cell of cells) expect(blocked.has(cell)).toBe(true);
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
        if (!body(feet).some((point) => prop.containsPoint(point))) continue;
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
