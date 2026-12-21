import type { Graphics } from "pixi.js";
import type { Point } from "../types";
import { project } from "./projection";

/** Row C working palette: fine ink contours over flat gouache washes. */
export const INK = 0x2b211c;
export const PAPER = 0xfff5dc;
export const BRASS = 0xe9b95c;
export const STONE = 0xdccbaa;
export const TEAL = 0x2f7a72;
export const CEDAR = 0xa9764a;

/** Projected pixel position of a world point lifted `height` pixels. */
export function raised(x: number, y: number, height = 0): Point {
  const ground = project({ x, y });
  return { x: ground.x, y: ground.y - height };
}

const flat = (points: readonly Point[]) => points.flatMap((p) => [p.x, p.y]);

export function wash(g: Graphics, points: readonly Point[], color: number, alpha = 1): void {
  g.poly(flat(points)).fill({ color, alpha });
}

/** A filled shape with an ink contour. */
export function inked(g: Graphics, points: readonly Point[], color: number, width = 1.5): void {
  g.poly(flat(points)).fill({ color }).stroke({ width, color: INK });
}

export function stroke(
  g: Graphics,
  from: Point,
  to: Point,
  { width = 1.5, color = INK, alpha = 1 } = {},
): void {
  g.moveTo(from.x, from.y).lineTo(to.x, to.y).stroke({ width, color, alpha });
}

/** The ground-plan rectangle of a box, lifted to `height`. */
export function plate(x0: number, y0: number, x1: number, y1: number, height = 0): Point[] {
  return [
    raised(x0, y0, height),
    raised(x1, y0, height),
    raised(x1, y1, height),
    raised(x0, y1, height),
  ];
}

/** An upright box. Only the south, east and top faces face the camera. */
export function box(
  g: Graphics,
  [x0, y0, x1, y1]: readonly [number, number, number, number],
  [bottom, top]: readonly [number, number],
  { south, east, lid }: { south: number; east: number; lid: number },
): void {
  inked(g, [raised(x0, y1, bottom), raised(x1, y1, bottom), raised(x1, y1, top), raised(x0, y1, top)], south);
  inked(g, [raised(x1, y0, bottom), raised(x1, y1, bottom), raised(x1, y1, top), raised(x1, y0, top)], east);
  inked(g, plate(x0, y0, x1, y1, top), lid);
}

/** Repeatable 0–1 grain so every load draws the same picture. */
export function grain(a: number, b: number, c = 0): number {
  const n = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
  return n - Math.floor(n);
}
