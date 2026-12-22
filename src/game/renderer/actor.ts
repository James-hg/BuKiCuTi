import { Graphics, type Container } from "pixi.js";
import type { Point } from "../types";
import { INK, inked, TEAL } from "./ink";
import { project } from "./projection";

const SHIRT = 0xf6e7c1;
const TROUSERS = 0x4d4a55;
const SKIN = 0xd8a079;
const HAIR = 0x3d2a22;
const OUTLINE = { width: 1.5, color: INK };

/** Points on the figure, in projected px from its feet. Art over one hides it. */
export const ACTOR_BODY: readonly Point[] = [
  { x: -4, y: -6 },
  { x: 4, y: -6 },
  { x: -7, y: -26 },
  { x: 7, y: -26 },
  { x: 0, y: -39 },
  { x: 0, y: -52 },
];

/**
 * The shopkeeper in a cream shirt and teal apron, drawn upward from the feet at
 * (0,0). About 60 projected px tall, so a little under the restaurant door.
 */
export function drawActor(): Graphics {
  const g = new Graphics({ label: "actor" });
  // The sun is upper left, so the ground shadow leans right.
  g.ellipse(3, 0, 15, 6).fill({ color: INK, alpha: 0.3 });

  for (const side of [-1, 1]) {
    // Leg and shoe, then the sleeve and hand that the shirt overlaps.
    g.roundRect(side * 4 - 3, -22, 6, 20, 2).fill({ color: TROUSERS }).stroke(OUTLINE);
    g.ellipse(side * 5, -2, 4.5, 2.5).fill({ color: INK });
    g.roundRect(side * 10.5 - 2.5, -42, 5, 19, 2.5).fill({ color: SHIRT }).stroke(OUTLINE);
    g.circle(side * 10.5, -22, 2.6).fill({ color: SKIN }).stroke(OUTLINE);
  }
  g.roundRect(-10, -44, 20, 24, 6).fill({ color: SHIRT }).stroke(OUTLINE);

  // Apron: neck straps, then bib and skirt, tied at the waist.
  g.moveTo(-5, -37).lineTo(-3, -44).moveTo(5, -37).lineTo(3, -44).stroke({ width: 2, color: TEAL });
  inked(g, [
    { x: -5, y: -37 },
    { x: 5, y: -37 },
    { x: 5, y: -30 },
    { x: 8, y: -30 },
    { x: 9, y: -12 },
    { x: -9, y: -12 },
    { x: -8, y: -30 },
    { x: -5, y: -30 },
  ], TEAL);
  g.moveTo(-8, -30).lineTo(8, -30).stroke({ width: 1, color: INK });

  g.circle(0, -51, 7.5).fill({ color: SKIN }).stroke(OUTLINE);
  // Hair over the crown, with a fringe.
  g.moveTo(-7.5, -51)
    .arc(0, -51, 7.5, Math.PI, 0)
    .quadraticCurveTo(3, -56, -1, -55)
    .quadraticCurveTo(-5, -54, -7.5, -51)
    .fill({ color: HAIR })
    .stroke(OUTLINE);
  for (const x of [-2.5, 2.5]) g.circle(x, -50, 1).fill({ color: INK });
  return g;
}

/** Stands `art` on a world point: feet there, sorted among the props by foot y. */
export function placeActor(art: Container, position: Point): void {
  const feet = project(position);
  art.position.set(feet.x, feet.y);
  art.zIndex = feet.y;
}
