import { Container } from "pixi.js";
import type { Point, Scene } from "../types";
import { lit } from "./art";
import { project } from "./projection";
import { drawRestaurant, type RestaurantStrip } from "./restaurant";

/** How see-through the restaurant turns while someone is behind it. */
const REVEAL_ALPHA = 0.4;

/** Sprites standing off the walkable ground, at the point where each meets it. */
const STANDING = [
  { name: "cedar-north", foot: { x: -0.45, y: 4.2 } },
  { name: "cedar-middle", foot: { x: -0.5, y: 6.6 } },
  { name: "cedar-south", foot: { x: -0.4, y: 9 } },
  { name: "ferry", foot: { x: 11.8, y: 1 } },
  { name: "pier", foot: { x: 14.3, y: 1.2 } },
] as const;

/** Static art for the street: flat terrain below depth-sorted props. */
export function drawStreet(scene: Scene): Container {
  // The pictures are painted for this one layout.
  if (scene.id !== "street") throw new Error(`No street art for scene ${scene.id}`);
  const terrain = lit("ground");
  terrain.label = "terrain";
  const street = new Container({ label: "street" });
  street.addChild(terrain, drawProps());
  return street;
}

/** Stands `figure` in the depth-sorted layer, among the props. */
export function addToStreet(street: Container, figure: Container): void {
  propsOf(street).addChild(figure);
}

/**
 * Fades the whole restaurant while a wall or roof in front of `figure` covers
 * one of its `body` points (offsets from the feet), so nobody walks out of sight.
 */
export function revealBehindRestaurant(
  street: Container,
  figure: Container,
  body: readonly Point[],
): void {
  const pieces = propsOf(street).children.filter((prop) =>
    prop.label.startsWith("building-"),
  ) as RestaurantStrip[];
  const points = body.map(({ x, y }) => ({ x: figure.x + x, y: figure.y + y }));
  const hidden = pieces.some(
    (piece) =>
      piece.zIndex > figure.zIndex &&
      points.some((point) => piece.containsPoint(point)),
  );
  for (const piece of pieces) piece.alpha = hidden ? REVEAL_ALPHA : 1;
}

function propsOf(street: Container): Container {
  return street.getChildByLabel("props")!;
}

function drawProps(): Container {
  const list = [
    ...STANDING.map(({ name, foot }) => ({ depth: project(foot).y, art: lit(name) })),
    ...drawRestaurant(),
  ];
  const props = new Container({ label: "props", sortableChildren: true });
  // Draw order is projected foot y. Adding in (y, label) order settles ties.
  list
    .sort((a, b) => a.depth - b.depth || a.art.label.localeCompare(b.art.label))
    .forEach(({ art, depth }) => {
      art.zIndex = depth;
      props.addChild(art);
    });
  return props;
}
