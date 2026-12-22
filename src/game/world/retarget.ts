import type { Actor, Cell, Scene } from "../types";
import { cellCenter, toCell } from "./grid";
import { findPath } from "./path";

/**
 * Sends `actor` to a new goal without moving it. Between cell centers it first
 * finishes the current step, so it never cuts a corner. Returns null when the
 * goal cannot be reached, or when an actor between centers has no step to
 * finish. The caller keeps the actor it has.
 */
export function retarget(
  scene: Scene,
  actor: Actor,
  goal: Cell,
): Actor | null {
  const { position } = actor;
  const here = toCell(position);
  const center = cellCenter(here);
  // `advance` snaps on arrival, so an actor at rest on a cell matches exactly.
  const centered = position.x === center.x && position.y === center.y;

  const from = centered ? here : actor.route[0];
  if (!from) return null;

  const path = findPath(scene, from, goal);
  if (!path) return null;
  return { position, route: centered ? path : [from, ...path] };
}
