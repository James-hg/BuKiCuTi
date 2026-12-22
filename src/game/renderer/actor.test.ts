import type { Container, Graphics } from "pixi.js";
import { describe, expect, it } from "vitest";
import { street } from "../content/scenes";
import { cellCenter } from "../world/grid";
import { isWalkable } from "../world/path";
import type { Cell, Point } from "../types";
import { ACTOR_BODY, drawActor, placeActor } from "./actor";
import { project } from "./projection";
import { addToStreet, drawStreet, revealBehindRestaurant } from "./street";

/** A street with the shopkeeper standing on it. */
function scene() {
  const art = drawStreet(street);
  const actor = drawActor();
  addToStreet(art, actor);
  const props = art.getChildByLabel("props") as Container;

  return {
    actor,
    props,
    others: () =>
      (props.children as Graphics[]).filter((prop) => prop !== actor),
    stand(position: Point) {
      placeActor(actor, position);
      revealBehindRestaurant(art, actor, ACTOR_BODY);
      props.sortChildren();
    },
  };
}

const isBuilding = (prop: Container) => prop.label.startsWith("building-");

const walkable: Cell[] = [];
for (let x = 0; x < street.size.width; x++) {
  for (let y = 0; y < street.size.height; y++) {
    if (isWalkable(street, { x, y })) walkable.push({ x, y });
  }
}

describe("drawActor", () => {
  it("is anchored at its feet", () => {
    const { minX, maxX, minY, maxY } = drawActor().getLocalBounds();
    // Feet and ground shadow at the origin, the figure standing above them.
    expect(maxY).toBeGreaterThan(0);
    expect(maxY).toBeLessThanOrEqual(8);
    expect(minY).toBeGreaterThanOrEqual(-62);
    expect(minY).toBeLessThan(-50);
    expect(minX).toBeGreaterThanOrEqual(-16);
    expect(maxX).toBeLessThanOrEqual(19);
  });

  it("has body points that all lie on the figure", () => {
    const art = drawActor();
    for (const point of ACTOR_BODY) expect(art.containsPoint(point)).toBe(true);
  });
});

describe("placeActor", () => {
  it("puts the feet on the projected point and sorts by their y", () => {
    const art = drawActor();
    placeActor(art, { x: 3.5, y: 9.25 });
    const feet = project({ x: 3.5, y: 9.25 });
    expect([art.position.x, art.position.y]).toEqual([feet.x, feet.y]);
    expect(art.zIndex).toBe(feet.y);
  });
});

describe("the shopkeeper on the street", () => {
  it("sorts among the props by foot y as it moves", () => {
    const { actor, props, stand } = scene();
    for (const position of [{ x: 8.5, y: 10.5 }, { x: 8.5, y: 2.5 }]) {
      stand(position);
      const depths = props.children.map((prop) => prop.zIndex);
      expect(props.children).toContain(actor);
      expect(depths).toEqual([...depths].sort((a, b) => a - b));
    }
  });

  it("leaves the restaurant solid while in front of it", () => {
    const { others, stand } = scene();
    stand(cellCenter(street.spawn));
    expect(others().every((prop) => prop.alpha === 1)).toBe(true);
  });

  it("fades the whole restaurant, and only it, while behind it", () => {
    const { others, stand } = scene();
    stand({ x: 8.5, y: 2.5 });
    for (const prop of others()) {
      if (isBuilding(prop)) expect(prop.alpha).toBeLessThan(0.6);
      else expect(prop.alpha).toBe(1);
    }
  });

  it("turns solid again on the way out", () => {
    const { others, stand } = scene();
    stand({ x: 8.5, y: 2.5 });
    stand(cellCenter(street.spawn));
    expect(others().every((prop) => prop.alpha === 1)).toBe(true);
  });

  it("is never covered by solid restaurant art on any open cell", () => {
    const { actor, others, stand } = scene();
    const hidden: string[] = [];
    let faded = 0;
    for (const cell of walkable) {
      stand(cellCenter(cell));
      const covering = others().filter(
        (prop) =>
          isBuilding(prop) &&
          prop.zIndex > actor.zIndex &&
          ACTOR_BODY.some((point) =>
            prop.containsPoint({
              x: actor.x + point.x,
              y: actor.y + point.y,
            }),
          ),
      );
      if (covering.some((prop) => prop.alpha === 1)) {
        hidden.push(`${cell.x},${cell.y}`);
      }
      if (covering.length) faded++;
    }
    expect(hidden).toEqual([]);
    // Guard against a vacuous pass: some open ground is behind the building.
    expect(faded).toBeGreaterThan(0);
  });
});
