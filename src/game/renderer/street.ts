import { Container, Graphics } from "pixi.js";
import { streetRestaurant, streetWater, type Footprint } from "../content/scenes";
import { cellCenter } from "../world/grid";
import type { Cell, Point, Scene } from "../types";
import { BRASS, CEDAR, grain, INK, inked, PAPER, plate, raised, STONE, stroke, wash } from "./ink";
import { project } from "./projection";
import { drawRestaurantCell } from "./restaurant";
import { drawCedar, drawFerry, drawPier } from "./scenery";

/** Deeper far from shore, so the water does not read as walkable tiles. */
const WATER = [0x437a78, 0x4f8a84];
const PAVING = [0xd6c6a6, 0xd0bf9e, 0xd3c2a2];
const PLANK = [CEDAR, 0xb28052];
const ROAD = 0x7b756b;
const VERGE = 0x647a4c;
const SLAB = 14;
/** How see-through the restaurant turns while someone is behind it. */
const REVEAL_ALPHA = 0.4;

/** A raised thing and the world point where it meets the ground. */
type Prop = { id: string; foot: Point; art: Graphics };

/** Static art for the street: flat terrain below depth-sorted props. */
export function drawStreet(scene: Scene): Container {
  const street = new Container({ label: "street" });
  street.addChild(drawTerrain(scene), drawProps(scene));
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
  ) as Graphics[];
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

function within({ x, y }: Cell, area: Footprint): boolean {
  return x >= area.x0 && x <= area.x1 && y >= area.y0 && y <= area.y1;
}

function drawTerrain(scene: Scene): Graphics {
  const g = new Graphics({ label: "terrain" });
  const { width, height } = scene.size;
  const shore = streetWater.y1 + 1;

  drawSlabEdges(g, width, height);
  // A planted verge outside the west edge, where nobody can walk.
  inked(g, plate(-0.9, shore, 0, height), VERGE);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const tile = plate(x, y, x + 1, y + 1);
      const tone = grain(x, y);
      if (within({ x, y }, streetWater)) {
        wash(g, tile, WATER[y - streetWater.y0]);
        drawWave(g, x + 0.2 + tone * 0.3, y + 0.3 + grain(y, x) * 0.4);
        continue;
      }
      const surface = y === shore ? PLANK[x % PLANK.length]
        : y === height - 1 ? ROAD
        : PAVING[Math.floor(tone * PAVING.length)];
      wash(g, tile, surface);
      // Fine joints keep the walkable grid legible without competing with props.
      tile.forEach((corner, i) =>
        stroke(g, corner, tile[(i + 1) % 4], { width: 1, alpha: 0.2 }),
      );
      drawSpeckle(g, x, y);
    }
  }

  for (let x = 0; x < width; x++) {
    for (const at of [0.33, 0.66]) {
      stroke(g, raised(x + at, shore), raised(x + at, shore + 1), { width: 1, alpha: 0.35 });
    }
    stroke(g, raised(x + 0.25, height - 0.5), raised(x + 0.65, height - 0.5), { width: 3, color: BRASS, alpha: 0.8 });
  }
  stroke(g, raised(0, shore), raised(width, shore), { width: 4 });
  stroke(g, raised(0, height - 1), raised(width, height - 1), { width: 5, color: STONE });
  stroke(g, raised(0, height - 1), raised(width, height - 1), { width: 1 });

  const door = entrance(scene);
  drawCrosswalk(g, door.approach.x, height - 1);
  drawShadows(g);
  // Door mat on the approach cell, hard against the wall.
  inked(g, plate(door.approach.x + 0.14, door.approach.y + 0.04, door.approach.x + 0.86, door.approach.y + 0.42), 0x8a5a34);
  inked(g, plate(door.approach.x + 0.24, door.approach.y + 0.11, door.approach.x + 0.76, door.approach.y + 0.35), BRASS, 1);
  return g;
}

/** The cut edge of the block along its two camera-facing sides. */
function drawSlabEdges(g: Graphics, width: number, height: number): void {
  const down = -SLAB;
  const shore = streetWater.y1 + 1;
  inked(g, [raised(-0.9, height), raised(width, height), raised(width, height, down), raised(-0.9, height, down)], 0x8b7a62);
  inked(g, [raised(width, shore), raised(width, height), raised(width, height, down), raised(width, shore, down)], 0x6f604d);
  inked(g, [raised(width, 0), raised(width, shore), raised(width, shore, down), raised(width, 0, down)], 0x2f5d5a);
}

function drawWave(g: Graphics, x: number, y: number): void {
  const from = raised(x, y);
  g.moveTo(from.x - 9, from.y)
    .quadraticCurveTo(from.x - 4, from.y - 5, from.x + 1, from.y)
    .quadraticCurveTo(from.x + 6, from.y + 5, from.x + 11, from.y)
    .stroke({ width: 1.5, color: PAPER, alpha: 0.45 });
}

/** Paper grain on the pavement, kept faint so the walking surface stays quiet. */
function drawSpeckle(g: Graphics, x: number, y: number): void {
  for (let i = 0; i < 5; i++) {
    const at = raised(x + 0.1 + grain(x, y, i + 1) * 0.8, y + 0.1 + grain(y, x, i + 7) * 0.8);
    g.circle(at.x, at.y, 1).fill({ color: INK, alpha: 0.16 });
  }
}

/** Zebra stripes run with the road and line up with the door. */
function drawCrosswalk(g: Graphics, x: number, y: number): void {
  for (let at = y + 0.14; at < y + 0.9; at += 0.3) {
    wash(g, plate(x - 0.3, at, x + 1.3, at + 0.16), PAPER, 0.85);
  }
}

/** The sun is upper left, so the restaurant shades the ground to its east. */
function drawShadows(g: Graphics): void {
  const east = streetRestaurant.x1 + 1;
  const south = streetRestaurant.y1 + 1;
  wash(g, [raised(east, streetRestaurant.y0), raised(east + 0.9, streetRestaurant.y0 + 0.6), raised(east + 0.9, south + 0.5), raised(east, south)], INK, 0.22);
  wash(g, plate(streetRestaurant.x0, south, east, south + 0.1), INK, 0.25);
}

function entrance(scene: Scene) {
  const site = scene.sites.find((candidate) => candidate.id === "entry");
  if (!site) throw new Error(`Scene ${scene.id} has no entry site`);
  return site;
}

function drawProps(scene: Scene): Container {
  const door = entrance(scene).cell;
  const list: Prop[] = [
    { id: "cedar-north", foot: { x: -0.45, y: 4.2 }, art: drawCedar(-0.45, 4.2, 110) },
    { id: "cedar-middle", foot: { x: -0.5, y: 6.6 }, art: drawCedar(-0.5, 6.6, 132) },
    { id: "cedar-south", foot: { x: -0.4, y: 9 }, art: drawCedar(-0.4, 9, 108) },
    { id: "ferry", foot: { x: 11.8, y: 1 }, art: drawFerry() },
    { id: "pier", foot: { x: 14.3, y: 1.2 }, art: drawPier() },
  ];
  for (let y = streetRestaurant.y0; y <= streetRestaurant.y1; y++) {
    for (let x = streetRestaurant.x0; x <= streetRestaurant.x1; x++) {
      list.push({
        id: `building-${x}-${y}`,
        foot: cellCenter({ x, y }),
        art: drawRestaurantCell({ x, y }, streetRestaurant, door),
      });
    }
  }

  const props = new Container({ label: "props", sortableChildren: true });
  // Draw order is projected foot y. Adding in (y, id) order settles ties.
  list
    .map((prop) => ({ ...prop, depth: project(prop.foot).y }))
    .sort((a, b) => a.depth - b.depth || a.id.localeCompare(b.id))
    .forEach(({ id, art, depth }) => {
      art.label = id;
      art.zIndex = depth;
      props.addChild(art);
    });
  return props;
}
