import { Container, Graphics } from "pixi.js";
import type { Cell, ObjectId, Point, Scene, Site } from "../types";
import { box, CEDAR, grain, INK, inked, PAPER, plate, raised, STONE, stroke, TEAL, wash } from "./ink";
import { drawPieces, drawWallFittings, LAMPLIGHT, panel, type Face, type Prop } from "./kitchen";
import { project } from "./projection";

/** Inner wall height and thickness. Their top stays within 90 px of the floor. */
const WALL = 80;
const THICK = 0.15;
const SILL = 8;
const WAINSCOT = 30;

const PLANKS = [0xc99060, 0xc28752, 0xcf9a68, 0xbe8250];
/** The north wall faces the light, the west wall faces away from it. */
const PLASTER = { north: 0xf1e2bf, west: 0xdfcba4 };
const PANELLING = { north: 0xa56a3c, west: 0x8b5631 };
const TILE = 0xe6ddc4;
const BRICK = { sunlit: 0xb8533b, shade: 0x8d3b2e };
const LEAF = [0x4f7d4a, 0x6b9a54];
const VINE = 0x3b5c36;

/** The family restaurant with its roof off: flat room below depth-sorted props. */
export function drawShop(scene: Scene): Container {
  const exit = siteOf(scene, "exit");
  const fridge = siteOf(scene, "fridge");
  const shop = new Container({ label: "shop" });
  shop.addChild(drawTerrain(scene, exit), drawProps(drawPieces(fridge.cell, exit.cell)));
  return shop;
}

function siteOf(scene: Scene, id: ObjectId): Site {
  const site = scene.sites.find((candidate) => candidate.id === id);
  if (!site) throw new Error(`Scene ${scene.id} has no ${id} site`);
  return site;
}

function drawProps(list: Prop[]): Container {
  const props = new Container({ label: "props", sortableChildren: true });
  // Draw order is projected foot y. Adding in (y, id) order settles ties.
  list
    .map((prop) => ({ ...prop, at: project(prop.foot) }))
    .sort((a, b) => a.at.y - b.at.y || a.id.localeCompare(b.id))
    .forEach(({ id, art, at }) => {
      art.label = id;
      // Pivoting on the foot leaves the art where it was drawn, foot readable.
      art.pivot.set(at.x, at.y);
      art.position.set(at.x, at.y);
      art.zIndex = at.y;
      props.addChild(art);
    });
  return props;
}

function drawTerrain(scene: Scene, exit: Site): Graphics {
  const g = new Graphics({ label: "terrain" });
  const { width, height } = scene.size;
  drawSlabEdges(g, width, height);
  drawFloor(g, width, height);
  drawWestWall(g, height);
  drawNorthWall(g, width);
  drawWallTops(g, width, height);
  drawWallFittings(g);
  drawShadows(g);
  drawMat(g, exit.approach);
  drawSills(g, width, height, exit.cell);
  return g;
}

/** The cut edge of the floor along its two open, camera-facing sides. */
function drawSlabEdges(g: Graphics, width: number, height: number): void {
  const south = height + THICK;
  const east = width + THICK;
  inked(g, [raised(-THICK, south), raised(east, south), raised(east, south, -12), raised(-THICK, south, -12)], 0x6e4a31);
  inked(g, [raised(east, -THICK), raised(east, south), raised(east, south, -12), raised(east, -THICK, -12)], 0x533623);
}

/** Planks run west to east, their joints on cell edges so the grid reads. */
function drawFloor(g: Graphics, width: number, height: number): void {
  for (let row = 0; row < height * 2; row++) {
    const y = row / 2;
    for (let from = -(row % 3); from < width; from += 3) {
      const [start, end] = [Math.max(from, 0), Math.min(from + 3, width)];
      if (start >= end) continue;
      wash(g, plate(start, y, end, y + 0.5), PLANKS[Math.floor(grain(row, from) * PLANKS.length)]);
      stroke(g, raised(start, y), raised(start, y + 0.5), { width: 1, alpha: 0.3 });
    }
    stroke(g, raised(0, y), raised(width, y), { width: 1, alpha: 0.2 });
  }
  // Faint paper grain.
  for (let i = 0; i < width * height * 4; i++) {
    const at = raised(grain(i, 1) * width, grain(i, 2) * height);
    g.circle(at.x, at.y, 1).fill({ color: INK, alpha: 0.14 });
  }
}

/** Cream plaster over boarded panelling. */
function drawPlaster(g: Graphics, face: Face, length: number, side: "north" | "west"): void {
  panel(g, face, [0, length], [0, WALL], PLASTER[side], 1.5);
  for (let i = 0; i < length * 8; i++) {
    const at = face(grain(i, 3) * length, WAINSCOT + grain(i, 4) * (WALL - WAINSCOT));
    g.circle(at.x, at.y, 1).fill({ color: CEDAR, alpha: 0.3 });
  }
  panel(g, face, [0, length], [0, WAINSCOT], PANELLING[side], 1.5);
  for (let at = 0.25; at < length; at += 0.25) {
    stroke(g, face(at, 3), face(at, WAINSCOT - 4), { width: 1, alpha: 0.35 });
  }
  panel(g, face, [0, length], [WAINSCOT - 4, WAINSCOT], CEDAR, 1);
}

/** A bare brick stretch of wall, coursed like the storefront. */
function drawBrick(g: Graphics, face: Face, [from, to]: readonly [number, number]): void {
  panel(g, face, [from, to], [0, WALL], BRICK.sunlit, 1.5);
  for (let course = 0, up = 0; up < WALL; course++, up += 9) {
    if (up) stroke(g, face(from, up), face(to, up), { width: 1, color: PAPER, alpha: 0.35 });
    for (let at = from + (course % 2 ? 0.2 : 0.4); at < to - 0.05; at += 0.4) {
      stroke(g, face(at, up), face(at, Math.min(up + 9, WALL)), { width: 1, color: PAPER, alpha: 0.3 });
    }
  }
}

/** Behind the dining table: a harbour picture, a paper lantern and a planter. */
function drawWestWall(g: Graphics, length: number): void {
  const face: Face = (along, height) => raised(0, along, height);
  drawPlaster(g, face, length, "west");
  drawBrick(g, face, [7.1, length]);
  drawPicture(g, face, [2.6, 4.4]);
  drawPlanter(g, face, 6);
  drawLantern(g, 1.9);
}

/** Behind the kitchen: tiles, a brick breast for the stove and trailing plants. */
function drawNorthWall(g: Graphics, length: number): void {
  const face: Face = (along, height) => raised(along, 0, height);
  drawPlaster(g, face, length, "north");
  panel(g, face, [3, 5.8], [WAINSCOT - 6, 46], TILE, 1.5);
  stroke(g, face(3, 35), face(5.8, 35), { width: 1, alpha: 0.3 });
  for (let at = 3.4; at < 5.8; at += 0.4) {
    stroke(g, face(at, WAINSCOT - 6), face(at, 46), { width: 1, alpha: 0.3 });
  }
  drawBrick(g, face, [5.8, 8.2]);
  drawPlanter(g, face, 1.2);
  drawPlanter(g, face, 2.1);
}

function drawPicture(g: Graphics, face: Face, [from, to]: readonly [number, number]): void {
  panel(g, face, [from, to], [38, 72], CEDAR, 1.5);
  const [left, right] = [from + 0.12, to - 0.12];
  const wide = right - left;
  panel(g, face, [left, right], [42, 68], 0xbfd8d0, 1);
  inked(g, [
    face(left, 50),
    face(left + wide * 0.25, 63),
    face(left + wide * 0.45, 53),
    face(left + wide * 0.7, 65),
    face(right, 52),
    face(right, 50),
  ], 0x5f8577, 1);
  panel(g, face, [left, right], [42, 50], TEAL, 1);
  stroke(g, face(left + wide * 0.2, 46), face(left + wide * 0.6, 46), { width: 1, color: PAPER });
}

/** A wall pot with sprigs above and vines trailing below. */
function drawPlanter(g: Graphics, face: Face, along: number): void {
  const at = face(along, 58);
  for (const [dx, leaves] of [[-7, 4], [1, 6], [8, 3]] as const) {
    let from = { x: at.x + dx / 2, y: at.y };
    for (let i = 1; i <= leaves; i++) {
      const to = { x: at.x + dx + (grain(along, dx, i) - 0.5) * 5, y: at.y + i * 6 };
      stroke(g, from, to, { width: 1.5, color: VINE });
      drawLeaf(g, to, i % 2 ? 1 : -1, LEAF[i % 2]);
      from = to;
    }
  }
  for (const [dx, side] of [[-4, -1], [1, 1], [5, 1]] as const) {
    drawLeaf(g, { x: at.x + dx, y: at.y - 9 + Math.abs(dx) / 2 }, side, LEAF[1]);
  }
  inked(g, [
    { x: at.x - 8, y: at.y - 5 },
    { x: at.x + 8, y: at.y - 5 },
    { x: at.x + 6, y: at.y + 6 },
    { x: at.x - 6, y: at.y + 6 },
  ], 0xb0603f);
}

/** A pointed leaf growing from `at`, to the left (-1) or the right (1). */
function drawLeaf(g: Graphics, { x, y }: Point, side: number, color: number): void {
  g.moveTo(x, y)
    .quadraticCurveTo(x + side * 3, y - 5, x + side * 9, y)
    .quadraticCurveTo(x + side * 4, y + 4, x, y)
    .fill({ color })
    .stroke({ width: 1, color: INK });
}

function drawLantern(g: Graphics, along: number): void {
  const out = 0.6;
  stroke(g, raised(0, along, 76), raised(out, along, 76), { width: 3 });
  stroke(g, raised(out, along, 76), raised(out, along, 62), { width: 1 });
  const at = raised(out, along, 51);
  g.ellipse(at.x, at.y, 17, 17).fill({ color: LAMPLIGHT, alpha: 0.25 });
  g.ellipse(at.x, at.y, 9, 11).fill({ color: LAMPLIGHT }).stroke({ width: 1.5, color: INK });
  for (const dy of [-5, 0, 5]) {
    stroke(g, { x: at.x - 8, y: at.y + dy }, { x: at.x + 8, y: at.y + dy }, { width: 1, alpha: 0.35 });
  }
  for (const dy of [-12, 11]) g.rect(at.x - 4, at.y + dy - 1, 8, 3).fill({ color: INK });
}

/** The stone coping and the brick showing at each cut end of the walls. */
function drawWallTops(g: Graphics, width: number, height: number): void {
  const westEnd: Face = (along, up) => raised(along, height, up);
  const northEnd: Face = (along, up) => raised(width, along, up);
  for (const [face, color] of [[westEnd, BRICK.sunlit], [northEnd, BRICK.shade]] as const) {
    panel(g, face, [-THICK, 0], [0, WALL], color, 1.5);
    for (let up = 9; up < WALL; up += 9) {
      stroke(g, face(-THICK, up), face(0, up), { width: 1, color: PAPER, alpha: 0.4 });
    }
  }
  inked(g, [
    raised(-THICK, -THICK, WALL),
    raised(width, -THICK, WALL),
    raised(width, 0, WALL),
    raised(0, 0, WALL),
    raised(0, height, WALL),
    raised(-THICK, height, WALL),
  ], STONE);
  stroke(g, raised(0, 0), raised(0, 0, WALL), { width: 2 });
}

/** The sun is upper left: soft shade under the west wall and east of furniture. */
function drawShadows(g: Graphics): void {
  wash(g, plate(0, 0, 0.3, 8), INK, 0.14);
  wash(g, plate(0.3, 0, 3, 0.2), INK, 0.14);
  wash(g, plate(3, 1.95, 9, 2.15), INK, 0.22);
  wash(g, plate(8.95, 0.9, 9.35, 2.15), INK, 0.22);
  wash(g, plate(4.3, 3.45, 6.15, 5), INK, 0.18);
  wash(
    g,
    Array.from({ length: 24 }, (_, i) => {
      const angle = (i / 24) * 2 * Math.PI;
      return raised(2.1 + 0.8 * Math.cos(angle), 3.1 + 0.8 * Math.sin(angle));
    }),
    INK,
    0.16,
  );
}

/** A door mat on the cell the player arrives on. */
function drawMat(g: Graphics, { x, y }: Cell): void {
  inked(g, plate(x + 0.12, y + 0.14, x + 0.88, y + 0.86), 0x7f5a3c);
  inked(g, plate(x + 0.22, y + 0.24, x + 0.78, y + 0.76), 0x9a7450, 1);
}

/** Low sills on the open south and east sides, broken at the doorway. */
function drawSills(g: Graphics, width: number, height: number, exit: Cell): void {
  const stone = { south: STONE, east: 0xb6a78b, lid: 0xe8dcc0 };
  const south = height + THICK;
  box(g, [0, height, exit.x + 0.2, south], [0, SILL], stone);
  box(g, [exit.x + 1, height, width, south], [0, SILL], stone);
  box(g, [width, 0, width + THICK, south], [0, SILL], stone);
  inked(g, plate(exit.x + 0.2, height, exit.x + 1, south), 0xb6a78b, 1);
}
