import { Graphics } from "pixi.js";
import type { Footprint } from "../content/scenes";
import type { Cell, Point } from "../types";
import { box, BRASS, grain, INK, inked, PAPER, plate, raised, STONE, stroke, TEAL, wash } from "./ink";

const WALL = 104;
const COPING = 8;
const BRICK_SUNLIT = 0xb8533b;
const BRICK_SHADE = 0x8d3b2e;
const AWNING = 0x93362f;
const AWNING_LIGHT = 0xa8483d;
const ROOF = 0x8c8478;
const LAMPLIGHT = 0xf0c276;
const SHADED_GLASS = 0x3f5f5c;

/**
 * The painted door frame: from and to along its cell in tiles, height in px. It
 * stands on the wall line y = door.y + 1. The door's hit area uses the same.
 */
export const DOOR_FRAME = { from: 0.08, to: 0.92, height: 84 } as const;

/** A wall surface addressed by distance along it (tiles) and height (pixels). */
type Face = (along: number, height: number) => Point;

/**
 * One cell's worth of the restaurant. Slicing the building by cell lets each
 * piece sort by its own foot y, so a character can pass in front of one wall
 * and behind another.
 */
export function drawRestaurantCell(cell: Cell, area: Footprint, door: Cell): Graphics {
  const g = new Graphics();
  const isSouth = cell.y === area.y1;
  const isEast = cell.x === area.x1;

  // Roof first: the walls' coping stands proud of its front edges.
  drawRoof(g, cell, area);
  if (isSouth) drawFront(g, cell, area, door);
  if (isEast) drawSide(g, cell, area);
  return g;
}

/** The sunlit storefront: windows, awning and the teal door. */
function drawFront(g: Graphics, cell: Cell, area: Footprint, door: Cell): void {
  const face: Face = (along, height) => raised(along, area.y1 + 1, height);
  const [from, to] = [cell.x, cell.x + 1];
  drawBrick(g, face, from, to, BRICK_SUNLIT);
  if (from === area.x0) stroke(g, face(from, 0), face(from, WALL + COPING), { width: 2 });

  drawStorefront(g, face, [from, to], [area.x0 + 0.3, door.x - 0.25]);
  drawStorefront(g, face, [from, to], [door.x + 1.35, area.x1 + 0.65]);
  drawAwning(g, area.y1 + 1, [from, to], [area.x0 + 0.15, door.x - 0.05]);

  if (cell.x === door.x) drawDoor(g, face, door.x);
  if (cell.x === door.x + 1) drawWallLamp(g, face(door.x + 1.12, 66));
}

/** The shaded east wall with its small windows and service fittings. */
function drawSide(g: Graphics, cell: Cell, area: Footprint): void {
  const face: Face = (along, height) => raised(area.x1 + 1, along, height);
  const [from, to] = [cell.y, cell.y + 1];
  drawBrick(g, face, from, to, BRICK_SHADE);
  // Restrained crosshatching on the side away from the sun.
  for (let at = from + 0.15; at < to - 0.2; at += 0.25) {
    stroke(g, face(at, 14), face(at + 0.18, 30), { width: 1, alpha: 0.25 });
  }
  if (to === area.y1 + 1) stroke(g, face(to, 0), face(to, WALL + COPING), { width: 2 });
  if (from === area.y0) {
    stroke(g, face(from, 0), face(from, WALL + COPING), { width: 2 });
    stroke(g, face(from + 0.2, 0), face(from + 0.2, WALL), { width: 4, color: 0x6f6a62 });
  }
  if (cell.y === area.y0 + 1 || cell.y === area.y0 + 2) {
    panel(g, face, [from + 0.2, from + 0.8], [38, 72], STONE);
    panel(g, face, [from + 0.26, from + 0.74], [42, 68], SHADED_GLASS);
    stroke(g, face(from + 0.5, 42), face(from + 0.5, 68), { color: STONE, width: 2 });
  }
  if (from === area.y1) panel(g, face, [from + 0.3, from + 0.65], [34, 58], 0x9a958b);
}

function panel(
  g: Graphics,
  face: Face,
  [from, to]: readonly [number, number],
  [low, high]: readonly [number, number],
  color: number,
): void {
  inked(g, [face(from, low), face(to, low), face(to, high), face(from, high)], color);
}

function drawBrick(g: Graphics, face: Face, from: number, to: number, color: number): void {
  wash(g, [face(from, 0), face(to, 0), face(to, WALL), face(from, WALL)], color);
  for (let course = 0, height = 9; height < WALL; course++, height += 9) {
    stroke(g, face(from, height), face(to, height), { width: 1, color: PAPER, alpha: 0.22 });
    for (let at = from + (course % 2 ? 0.25 : 0.5); at < to; at += 0.5) {
      stroke(g, face(at, height - 9), face(at, height), { width: 1, color: PAPER, alpha: 0.18 });
    }
  }
  // Stone plinth and coping, with contours only along the outer edges.
  wash(g, [face(from, 0), face(to, 0), face(to, 9), face(from, 9)], 0xa8988a);
  stroke(g, face(from, 9), face(to, 9), { width: 1 });
  wash(g, [face(from, WALL), face(to, WALL), face(to, WALL + COPING), face(from, WALL + COPING)], STONE);
  stroke(g, face(from, 0), face(to, 0), { width: 2 });
  stroke(g, face(from, WALL), face(to, WALL));
  stroke(g, face(from, WALL + COPING), face(to, WALL + COPING));
}

/** The part of a lamplit window that falls within this cell. */
function drawStorefront(
  g: Graphics,
  face: Face,
  [cellFrom, cellTo]: readonly [number, number],
  [start, end]: readonly [number, number],
): void {
  const from = Math.max(cellFrom, start);
  const to = Math.min(cellTo, end);
  if (from >= to) return;

  wash(g, [face(from, 22), face(to, 22), face(to, 70), face(from, 70)], TEAL);
  wash(g, [face(from, 27), face(to, 27), face(to, 66), face(from, 66)], LAMPLIGHT);
  wash(g, [face(from, 27), face(to, 27), face(to, 40), face(from, 40)], 0xc98f55);
  for (const height of [22, 27, 54, 70]) stroke(g, face(from, height), face(to, height));
  for (let at = start; at <= end + 0.001; at += (end - start) / Math.ceil((end - start) / 0.6)) {
    if (at < from - 0.001 || at > to + 0.001) continue;
    stroke(g, face(at, 22), face(at, 70), { width: 3, color: TEAL });
    stroke(g, face(at, 22), face(at, 70), { width: 1 });
  }
  const lantern = face((from + to) / 2, 50);
  stroke(g, face((from + to) / 2, 66), lantern, { width: 1 });
  g.ellipse(lantern.x, lantern.y, 4, 6).fill({ color: 0xd9663f }).stroke({ width: 1, color: INK });
}

function drawAwning(
  g: Graphics,
  wall: number,
  [cellFrom, cellTo]: readonly [number, number],
  [start, end]: readonly [number, number],
): void {
  const from = Math.max(cellFrom, start);
  const to = Math.min(cellTo, end);
  if (from >= to) return;

  const back = (at: number) => raised(at, wall, 92);
  const lip = (at: number) => raised(at, wall + 0.38, 76);
  wash(g, [back(from), back(to), lip(to), lip(from)], AWNING);
  for (let at = from; at < to - 0.01; at += 0.4) {
    const next = Math.min(at + 0.2, to);
    wash(g, [back(at), back(next), lip(next), lip(at)], AWNING_LIGHT);
  }
  for (let at = from + 0.1; at < to; at += 0.2) {
    const tip = lip(at);
    g.circle(tip.x, tip.y + 2, 4).fill({ color: AWNING }).stroke({ width: 1, color: INK });
  }
  stroke(g, back(from), back(to));
  stroke(g, lip(from), lip(to));
  if (from === start) stroke(g, back(from), lip(from));
  if (to === end) stroke(g, back(to), lip(to));
}

function drawDoor(g: Graphics, face: Face, at: number): void {
  panel(g, face, [at + DOOR_FRAME.from, at + DOOR_FRAME.to], [0, DOOR_FRAME.height], STONE);
  panel(g, face, [at + 0.16, at + 0.84], [0, 77], TEAL);
  panel(g, face, [at + 0.27, at + 0.73], [43, 69], LAMPLIGHT);
  stroke(g, face(at + 0.5, 43), face(at + 0.5, 69), { color: TEAL, width: 2 });
  stroke(g, face(at + 0.27, 56), face(at + 0.73, 56), { color: TEAL, width: 2 });
  panel(g, face, [at + 0.27, at + 0.73], [9, 33], 0x26665f);
  const knob = face(at + 0.74, 38);
  g.circle(knob.x, knob.y, 3).fill({ color: BRASS }).stroke({ width: 1, color: INK });
  panel(g, face, [at + 0.02, at + 0.98], [DOOR_FRAME.height, 92], STONE);
}

function drawWallLamp(g: Graphics, at: Point): void {
  g.rect(at.x - 4, at.y - 7, 8, 12).fill({ color: BRASS }).stroke({ width: 1.5, color: INK });
  g.poly([at.x - 6, at.y - 7, at.x + 6, at.y - 7, at.x, at.y - 13]).fill({ color: INK });
}

function drawRoof(g: Graphics, cell: Cell, area: Footprint): void {
  const { x, y } = cell;
  wash(g, plate(x, y, x + 1, y + 1, WALL), ROOF);
  for (let i = 0; i < 6; i++) {
    const at = raised(x + 0.1 + grain(x, y, i) * 0.8, y + 0.1 + grain(y, x, i + 9) * 0.8, WALL);
    const leaf = i === 0 && grain(x, y, 40) > 0.55;
    g.circle(at.x, at.y, leaf ? 2.5 : 1.2).fill({ color: leaf ? 0xc27a3e : INK, alpha: leaf ? 1 : 0.3 });
  }

  // Back coping. The south and east runs belong to the walls.
  if (y === area.y0) drawCoping(g, raised(x, y, WALL), raised(x + 1, y, WALL));
  if (x === area.x0) drawCoping(g, raised(x, y, WALL), raised(x, y + 1, WALL));

  if (x === area.x0 + 2 && y === area.y0 + 1) {
    box(g, [x + 0.15, y + 0.2, x + 0.85, y + 0.75], [WALL, WALL + 26], { south: 0xc4beb0, east: 0x948f84, lid: 0xd8d2c3 });
    for (const up of [8, 13, 18]) {
      stroke(g, raised(x + 0.25, y + 0.75, WALL + up), raised(x + 0.75, y + 0.75, WALL + up), { width: 1 });
    }
  }
  if (x === area.x1 - 1 && y === area.y0 + 1) {
    box(g, [x + 0.1, y + 0.15, x + 0.9, y + 0.85], [WALL, WALL + 6], { south: STONE, east: 0xb6a78b, lid: STONE });
    inked(g, plate(x + 0.2, y + 0.25, x + 0.8, y + 0.75, WALL + 6), 0x7fb0ac);
  }
}

function drawCoping(g: Graphics, from: Point, to: Point): void {
  const up = (p: Point) => ({ x: p.x, y: p.y - COPING });
  inked(g, [from, to, up(to), up(from)], 0xbfae90, 1);
}
