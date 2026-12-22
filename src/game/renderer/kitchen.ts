import { Graphics } from "pixi.js";
import { shopCounter, shopIsland, shopTable } from "../content/scenes";
import type { Cell, Point } from "../types";
import { box, BRASS, CEDAR, INK, inked, PAPER, plate, raised, STONE, stroke, TEAL, wash } from "./ink";

/** A raised thing and the world point where it meets the ground. */
export type Prop = { id: string; foot: Point; art: Graphics };

/**
 * Heights in projected px. Low furniture stays within 32 of the floor, so it
 * never reaches the shopkeeper's chest.
 */
const COUNTER = 24;
const TABLE = 20;
const FRIDGE = 80;
/** The back counter's depth, from just off the wall to just inside its cells. */
const BACK = 0.05;
const FRONT = 1.95;

const STEEL = { south: 0xb9bdb6, east: 0x959a93, lid: 0xd9dcd3 };
const TIMBER = { south: 0xa56a3c, east: 0x83522f, lid: 0xd7c7a6 };
const TABLETOP = 0xbd7f45;
const TABLE_RIM = 0x8a5630;
const HOB = 0x4a4643;
const GLASS = 0x4b5653;
const GREENS = 0x6f9a4c;
const MEAT = 0xc4594b;
const BROTH = 0xc0432d;
const STOCK = 0xead29a;
export const LAMPLIGHT = 0xf6dc9a;
const DOOR_PANEL = 0x26665f;
const OUTLINE = { width: 1.5, color: INK };

type Rect = readonly [number, number, number, number];
type Span = readonly [number, number];
type Faces = { south: number; east: number; lid: number };
type Joins = { west?: boolean; east?: boolean };
/** A flat upright surface, addressed by distance along it (tiles) and height (px). */
export type Face = (along: number, height: number) => Point;

/** Every standing piece of the room: kitchen, dining corner and door. */
export function drawPieces(fridge: Cell, exit: Cell): Prop[] {
  const list: Prop[] = [];
  const add = (id: string, x: number, y: number, art: Graphics) =>
    list.push({ id, foot: { x, y }, art });

  // One column each, two cells deep, west to east.
  const run = [drawSink, drawChoppingBoard, drawCrockery, drawStockpot, drawBurner];
  run.forEach((draw, i) => {
    const x = shopCounter.x0 + i;
    add(`counter-${x}`, x + 0.5, shopCounter.y1, draw(x));
  });
  add("fridge", fridge.x + 0.5, fridge.y, drawFridge(fridge.x));

  const middle = { x: shopTable.x1, y: shopTable.y1 };
  add("table-west", middle.x - 0.5, middle.y, drawTableHalf(middle, "west"));
  add("table-east", middle.x + 0.5, middle.y, drawTableHalf(middle, "east"));
  for (const [side, dx, dy] of [
    ["north", 0, -0.7],
    ["west", -0.7, 0],
    ["east", 0.7, 0],
    ["south", 0, 0.7],
  ] as const) {
    add(`chair-${side}`, middle.x + dx, middle.y + dy, drawChair(middle.x + dx, middle.y + dy, side));
  }

  add("island-west", shopIsland.x0 + 0.5, shopIsland.y1, drawIslandHalf("west"));
  add("island-east", shopIsland.x1 + 0.5, shopIsland.y1, drawIslandHalf("east"));
  list.push(drawDoor(exit));
  return list;
}

/** Crockery shelf and extractor hood, fixed to the north wall. */
export function drawWallFittings(g: Graphics): void {
  box(g, [3.2, 0, 5.6, 0.22], [50, 54], TIMBER);
  for (const [x, count] of [[3.5, 3], [4.1, 2]] as const) {
    for (let i = 0; i < count; i++) cylinder(g, { x, y: 0.12 }, 0.1, [54 + i * 4, 58 + i * 4], PAPER, STONE);
  }
  for (const [x, color] of [[4.65, BROTH], [5.0, GREENS], [5.35, BRASS]] as const) {
    cylinder(g, { x, y: 0.12 }, 0.09, [54, 65], color, CEDAR);
  }

  // Hood: a lip, a sloping canopy and a short duct.
  const [shoulder, neck] = [63, 73];
  box(g, [6.1, 0, 7.6, 0.45], [57, shoulder], STEEL);
  inked(g, [raised(6.1, 0.45, shoulder), raised(7.6, 0.45, shoulder), raised(7.15, 0.25, neck), raised(6.55, 0.25, neck)], STEEL.south);
  inked(g, [raised(7.6, 0.45, shoulder), raised(7.6, 0, shoulder), raised(7.15, 0, neck), raised(7.15, 0.25, neck)], STEEL.east);
  box(g, [6.6, 0, 7.1, 0.25], [neck, 80], STEEL);
  stroke(g, raised(6.2, 0.45, 60), raised(7.5, 0.45, 60), { width: 2, color: GLASS });
}

/** A box that runs into its neighbors: no ink line where two columns meet. */
function joined(g: Graphics, [x0, y0, x1, y1]: Rect, [bottom, top]: Span, colors: Faces, joins: Joins): void {
  const front = [raised(x0, y1, bottom), raised(x1, y1, bottom), raised(x1, y1, top), raised(x0, y1, top)];
  wash(g, front, colors.south);
  stroke(g, front[0], front[1]);
  stroke(g, front[3], front[2]);
  if (!joins.west) stroke(g, front[0], front[3]);
  if (!joins.east) {
    inked(g, [raised(x1, y0, bottom), raised(x1, y1, bottom), raised(x1, y1, top), raised(x1, y0, top)], colors.east);
  }
  const lid = plate(x0, y0, x1, y1, top);
  wash(g, lid, colors.lid);
  stroke(g, lid[0], lid[1]);
  stroke(g, lid[3], lid[2]);
  if (!joins.west) stroke(g, lid[0], lid[3]);
  if (!joins.east) stroke(g, lid[1], lid[2]);
}

/** A rectangle drawn flat on an upright surface. */
export function panel(g: Graphics, face: Face, [from, to]: Span, [low, high]: Span, color: number, line = 1): void {
  inked(g, [face(from, low), face(to, low), face(to, high), face(from, high)], color, line);
}

/** A round thing standing on a world point: pot, bowl, jar. */
function cylinder(g: Graphics, at: Point, radius: number, [bottom, top]: Span, side: number, lid: number): void {
  const foot = raised(at.x, at.y);
  // A ground circle shows as an ellipse twice as wide as it is tall.
  const rx = radius * 48 * Math.SQRT2;
  const ry = rx / 2;
  g.ellipse(foot.x, foot.y - bottom, rx, ry).fill({ color: side }).stroke(OUTLINE);
  g.rect(foot.x - rx, foot.y - top, 2 * rx, top - bottom).fill({ color: side });
  for (const dx of [-rx, rx]) {
    stroke(g, { x: foot.x + dx, y: foot.y - top }, { x: foot.x + dx, y: foot.y - bottom });
  }
  g.ellipse(foot.x, foot.y - top, rx, ry).fill({ color: lid }).stroke(OUTLINE);
}

/** A cabinet one column wide in the back counter's run, with two doors. */
function cabinet(x: number, colors: Faces, joins: Joins): { g: Graphics; face: Face } {
  const g = new Graphics();
  const face: Face = (along, height) => raised(along, FRONT, height);
  joined(g, [x, BACK, x + 1, FRONT], [0, COUNTER], colors, joins);
  for (const from of [x + 0.08, x + 0.53]) {
    panel(g, face, [from, from + 0.39], [4, 18], colors.south);
  }
  for (const along of [x + 0.4, x + 0.6]) {
    stroke(g, face(along, 9), face(along, 14), { width: 2 });
  }
  return { g, face };
}

function drawSink(x: number): Graphics {
  const { g, face } = cabinet(x, STEEL, { east: true });
  inked(g, plate(x + 0.14, 0.55, x + 0.86, 1.6, COUNTER), STEEL.east);
  inked(g, plate(x + 0.24, 0.68, x + 0.76, 1.46, COUNTER), GLASS, 1);
  const base = raised(x + 0.5, 0.35, COUNTER);
  const spout = raised(x + 0.5, 0.75, COUNTER + 6);
  g.moveTo(base.x, base.y).lineTo(base.x, base.y - 8).lineTo(spout.x, spout.y - 2).lineTo(spout.x, spout.y)
    .stroke({ width: 3, color: INK });
  // A tea towel over the front edge.
  panel(g, face, [x + 0.62, x + 0.86], [8, 23], PAPER);
  stroke(g, face(x + 0.62, 12), face(x + 0.86, 12), { width: 2, color: MEAT });
  return g;
}

function drawChoppingBoard(x: number): Graphics {
  const { g } = cabinet(x, TIMBER, { west: true, east: true });
  box(g, [x + 0.15, 0.7, x + 0.85, 1.6], [COUNTER, COUNTER + 3], { south: CEDAR, east: CEDAR, lid: 0xd19a5f });
  for (const [dx, y] of [[0.35, 0.95], [0.5, 1.05], [0.42, 1.2], [0.6, 0.9]] as const) {
    const at = raised(x + dx, y, COUNTER + 5);
    g.ellipse(at.x, at.y, 7, 4).fill({ color: GREENS }).stroke({ width: 1, color: INK });
  }
  // The knife lies beside the greens.
  stroke(g, raised(x + 0.68, 1.1, COUNTER + 4), raised(x + 0.68, 1.45, COUNTER + 4), { width: 3, color: STEEL.lid });
  stroke(g, raised(x + 0.68, 1.45, COUNTER + 4), raised(x + 0.68, 1.58, COUNTER + 4), { width: 3 });
  return g;
}

function drawCrockery(x: number): Graphics {
  const { g } = cabinet(x, TIMBER, { west: true, east: true });
  for (let i = 0; i < 2; i++) {
    cylinder(g, { x: x + 0.35, y: 0.7 }, 0.17, [COUNTER + i * 3, COUNTER + 3 + i * 3], PAPER, STONE);
  }
  cylinder(g, { x: x + 0.65, y: 1.35 }, 0.13, [COUNTER, COUNTER + 7], CEDAR, TIMBER.south);
  for (const dx of [-3, 0, 3]) {
    const at = raised(x + 0.65, 1.35, COUNTER + 7);
    stroke(g, { x: at.x + dx * 0.6, y: at.y }, { x: at.x + dx, y: at.y - 1 }, { width: 2, color: CEDAR });
  }
  return g;
}

/** The half of the stove top that carries the stockpot. */
function drawStockpot(x: number): Graphics {
  const g = drawStove(x, { west: true, east: true });
  cylinder(g, { x: x + 0.5, y: 1.05 }, 0.25, [COUNTER, COUNTER + 6], STEEL.south, STEEL.lid);
  const knob = raised(x + 0.5, 1.05, COUNTER + 6);
  g.circle(knob.x, knob.y, 2).fill({ color: INK });
  return g;
}

function drawBurner(x: number): Graphics {
  const g = drawStove(x, { west: true });
  burner(g, x + 0.5, 1.05);
  return g;
}

function drawStove(x: number, joins: Joins): Graphics {
  const g = new Graphics();
  const face: Face = (along, height) => raised(along, FRONT, height);
  joined(g, [x, BACK, x + 1, FRONT], [0, COUNTER], STEEL, joins);
  inked(g, plate(x + 0.08, 0.2, x + 0.92, 1.8, COUNTER), HOB, 1);
  burner(g, x + 0.5, 0.55);
  // Oven door, rail and dials.
  panel(g, face, [x + 0.1, x + 0.9], [3, 15], GLASS);
  stroke(g, face(x + 0.18, 16), face(x + 0.82, 16), { width: 2 });
  for (const dx of [0.25, 0.5, 0.75]) {
    const at = face(x + dx, 20);
    g.circle(at.x, at.y, 2).fill({ color: INK });
  }
  return g;
}

function burner(g: Graphics, x: number, y: number): void {
  const at = raised(x, y, COUNTER);
  g.ellipse(at.x, at.y, 16, 8).stroke({ width: 2, color: STEEL.east });
  g.ellipse(at.x, at.y, 7, 3.5).stroke({ width: 2, color: STEEL.east });
}

/** A tall two-door fridge, with a length of counter between it and the wall. */
function drawFridge(x: number): Graphics {
  const g = new Graphics();
  const back = 0.7;
  joined(g, [x, BACK, x + 1, back], [0, COUNTER], STEEL, { west: true });

  const [left, right] = [x + 0.05, x + 0.95];
  const face: Face = (along, height) => raised(along, FRONT, height);
  box(g, [left, back, right, FRONT], [0, FRIDGE], STEEL);
  // Restrained crosshatching on the side away from the sun.
  for (let height = 14; height < FRIDGE - 12; height += 9) {
    stroke(g, raised(right, back + 0.2, height), raised(right, back + 0.6, height + 8), { width: 1, alpha: 0.25 });
  }
  const middle = x + 0.5;
  stroke(g, face(middle, 22), face(middle, FRIDGE - 4));
  stroke(g, face(left, 22), face(right, 22));
  for (const along of [middle - 0.09, middle + 0.09]) {
    stroke(g, face(along, 40), face(along, 60), { width: 4 });
    stroke(g, face(along, 40), face(along, 60), { width: 2, color: STEEL.lid });
  }
  stroke(g, face(x + 0.3, 15), face(x + 0.7, 15), { width: 3 });
  stroke(g, face(left + 0.08, 28), face(left + 0.08, 72), { width: 3, color: PAPER, alpha: 0.6 });
  stroke(g, face(left, FRIDGE - 4), face(right, FRIDGE - 4), { width: 1 });
  return g;
}

type World = readonly [number, number];

/** The half of a circle on the floor plan that one table column owns. */
function halfRing([cx, cy]: World, radius: number, side: "west" | "east"): World[] {
  const start = side === "west" ? Math.PI / 2 : -Math.PI / 2;
  return Array.from({ length: 17 }, (_, i) => {
    const angle = start + (i / 16) * Math.PI;
    return [cx + radius * Math.cos(angle), cy + radius * Math.sin(angle)] as const;
  });
}

/** Half a round slab. The straight cut is left without ink. */
function halfDisc(g: Graphics, ring: readonly World[], height: number, color: number): void {
  const points = ring.map(([x, y]) => raised(x, y, height));
  wash(g, points, color);
  for (let i = 1; i < points.length; i++) stroke(g, points[i - 1], points[i]);
}

/** The round hotpot table, one column at a time so figures sort beside it. */
function drawTableHalf(middle: Point, side: "west" | "east"): Graphics {
  const g = new Graphics();
  const center = [middle.x, middle.y] as const;
  // The pedestal goes in first, so both halves of the top cover it.
  if (side === "west") {
    cylinder(g, middle, 0.24, [0, 3], TABLE_RIM, TABLE_RIM);
    cylinder(g, middle, 0.08, [3, TABLE - 4], TABLE_RIM, TABLE_RIM);
  }
  halfDisc(g, halfRing(center, 0.62, side), TABLE - 4, TABLE_RIM);
  halfDisc(g, halfRing(center, 0.62, side), TABLE, TABLETOP);

  const bowls = side === "west" ? [[-0.42, 0]] : [[0, -0.42], [0.42, 0], [0, 0.42]];
  for (const [dx, dy] of bowls) {
    cylinder(g, { x: middle.x + dx, y: middle.y + dy }, 0.09, [TABLE, TABLE + 3], PAPER, STONE);
  }
  if (side === "east") drawHotpot(g, middle);
  return g;
}

/** A split pot, red broth one side and clear stock the other. */
function drawHotpot(g: Graphics, at: Point): void {
  cylinder(g, at, 0.24, [TABLE, TABLE + 2], HOB, HOB);
  cylinder(g, at, 0.2, [TABLE + 2, TABLE + 8], STEEL.south, STOCK);
  const top = raised(at.x, at.y, TABLE + 8);
  g.moveTo(top.x, top.y - 5)
    .quadraticCurveTo(top.x + 7, top.y, top.x, top.y + 5)
    .quadraticCurveTo(top.x - 17, top.y + 5, top.x - 11, top.y)
    .quadraticCurveTo(top.x - 9, top.y - 5, top.x, top.y - 5)
    .fill({ color: BROTH });
  g.moveTo(top.x, top.y - 6).quadraticCurveTo(top.x + 7, top.y, top.x, top.y + 6).stroke(OUTLINE);
}

/** A dining chair facing the table, its back on the `side` away from it. */
function drawChair(x: number, y: number, side: "north" | "west" | "east" | "south"): Graphics {
  const g = new Graphics();
  const half = 0.16;
  for (const dx of [-half, half]) {
    for (const dy of [-half, half]) {
      stroke(g, raised(x + dx, y + dy), raised(x + dx, y + dy, 11), { width: 3 });
    }
  }
  const wood = { south: TABLE_RIM, east: TABLE_RIM, lid: TABLETOP };
  box(g, [x - half, y - half, x + half, y + half], [11, 14], wood);

  const rail: Rect =
    side === "north" ? [x - half, y - half, x + half, y - half + 0.05]
    : side === "south" ? [x - half, y + half - 0.05, x + half, y + half]
    : side === "west" ? [x - half, y - half, x - half + 0.05, y + half]
    : [x + half - 0.05, y - half, x + half, y + half];
  const [x0, y0, x1, y1] = rail;
  for (const [px, py] of [[x0, y0], [x1, y1]] as const) {
    stroke(g, raised(px, py, 14), raised(px, py, 28), { width: 3 });
  }
  box(g, rail, [24, 30], wood);
  return g;
}

/** The steel prep island: open legs, a lower shelf and the day's trays. */
function drawIslandHalf(side: "west" | "east"): Graphics {
  const g = new Graphics();
  const west = side === "west";
  const middle = shopIsland.x1;
  const [x0, x1] = west ? [shopIsland.x0 + 0.08, middle] : [middle, shopIsland.x1 + 0.92];
  const [y0, y1] = [shopIsland.y0 + 0.2, shopIsland.y1 + 0.8];
  const joins = west ? { east: true } : { west: true };
  const outer = west ? x0 + 0.05 : x1 - 0.05;
  const leg = (y: number) => {
    stroke(g, raised(outer, y), raised(outer, y, COUNTER - 4), { width: 5 });
    stroke(g, raised(outer, y), raised(outer, y, COUNTER - 4), { width: 2, color: STEEL.south });
  };

  leg(y0 + 0.05);
  joined(g, [x0, y0 + 0.05, x1, y1 - 0.05], [6, 8], STEEL, joins);
  // Stock pots and a crate near the front, where the open side shows them.
  if (west) {
    for (const x of [x0 + 0.3, x0 + 0.68]) {
      cylinder(g, { x, y: 4.52 }, 0.15, [8, 17], STEEL.east, STEEL.lid);
    }
  } else {
    box(g, [x0 + 0.15, 4.2, x0 + 0.62, 4.66], [8, 17], TIMBER);
  }
  leg(y1 - 0.05);
  joined(g, [x0, y0, x1, y1], [COUNTER - 4, COUNTER], STEEL, joins);

  if (west) {
    tray(g, [x0 + 0.18, 3.45, x1 - 0.14, 4.45], GREENS);
  } else {
    tray(g, [x0 + 0.08, 3.4, x0 + 0.66, 4.2], MEAT);
    for (const y of [3.65, 3.85, 4.05]) {
      stroke(g, raised(x0 + 0.18, y, COUNTER + 4), raised(x0 + 0.56, y, COUNTER + 4), { width: 2, color: PAPER });
    }
    cylinder(g, { x: x0 + 0.55, y: 4.5 }, 0.17, [COUNTER, COUNTER + 6], STEEL.south, STEEL.east);
  }
  return g;
}

function tray(g: Graphics, rect: Rect, filling: number): void {
  const [x0, y0, x1, y1] = rect;
  box(g, rect, [COUNTER, COUNTER + 4], STEEL);
  inked(g, plate(x0 + 0.06, y0 + 0.06, x1 - 0.06, y1 - 0.06, COUNTER + 4), filling, 1);
  if (filling !== GREENS) return;
  for (let i = 0; i < 6; i++) {
    const at = raised(x0 + 0.18 + (i % 2) * 0.22, y0 + 0.18 + i * 0.12, COUNTER + 5);
    g.circle(at.x, at.y, 3.5).fill({ color: 0x86ad5a }).stroke({ width: 1, color: INK });
  }
}

/**
 * The exit door as painted: along its cell and out to its front in tiles, height
 * in px. The door's hit area uses the same.
 */
export const EXIT_FRAME = { from: 0.25, to: 0.95, front: 0.96, height: 72 } as const;

/** The teal way out, standing on the open south side of its own cell. */
function drawDoor(cell: Cell): Prop {
  const g = new Graphics();
  const { height } = EXIT_FRAME;
  const front = cell.y + EXIT_FRAME.front;
  const [left, right] = [cell.x + EXIT_FRAME.from, cell.x + EXIT_FRAME.to];
  const face: Face = (along, up) => raised(along, front, up);

  box(g, [left, front - 0.08, right, front], [0, height], { south: STONE, east: 0xb6a78b, lid: STONE });
  panel(g, face, [left + 0.07, right - 0.07], [0, height - 6], TEAL);
  const [from, to] = [left + 0.14, right - 0.14];
  panel(g, face, [from, to], [34, 59], LAMPLIGHT);
  stroke(g, face((from + to) / 2, 34), face((from + to) / 2, 59), { width: 2, color: TEAL });
  for (const up of [42, 50]) stroke(g, face(from, up), face(to, up), { width: 2, color: TEAL });
  panel(g, face, [from, to], [8, 26], DOOR_PANEL);
  const knob = face(right - 0.13, 30);
  g.circle(knob.x, knob.y, 3).fill({ color: BRASS }).stroke({ width: 1, color: INK });

  return { id: "exit", foot: { x: cell.x + 0.6, y: front }, art: g };
}
