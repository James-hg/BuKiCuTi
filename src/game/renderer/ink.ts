import type { Point } from "../types";
import { project } from "./projection";

/** Colors of the prompts, outlines and cues drawn over the art. */
export const INK = 0x2b211c;
export const PAPER = 0xfff5dc;
export const BRASS = 0xe9b95c;

/** Projected pixel position of a world point lifted `height` pixels. */
export function raised(x: number, y: number, height = 0): Point {
  const ground = project({ x, y });
  return { x: ground.x, y: ground.y - height };
}
