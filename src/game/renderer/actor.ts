import { Container } from "pixi.js";
import type { Point } from "../types";
import { lit } from "./art";
import { project } from "./projection";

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
 * The shopkeeper in a cream shirt and teal apron over a soft shadow, painted
 * with the feet at (0,0). About 60 projected px tall, so a little under the
 * restaurant door. Needs the art loaded.
 */
export function drawActor(): Container {
  const actor = new Container({ label: "actor" });
  actor.addChild(lit("shadow"), lit("actor"));
  return actor;
}

/** Stands `art` on a world point: feet there, sorted among the props by foot y. */
export function placeActor(art: Container, position: Point): void {
  const feet = project(position);
  art.position.set(feet.x, feet.y);
  art.zIndex = feet.y;
}
