import type { Actor } from "../types";
import { cellCenter } from "./grid";

/** World tiles. Summed frame times may fall this far short and still arrive. */
const ARRIVAL_TOLERANCE = 1e-9;

const isPositive = (value: number) => Number.isFinite(value) && value > 0;

/**
 * Moves `actor` along its route for `seconds`, carrying leftover distance past
 * each waypoint and dropping the cells it reaches. Never mutates its input, and
 * returns that same object when there is nothing to do.
 */
export function advance(
  actor: Actor,
  seconds: number,
  tilesPerSecond: number,
): Actor {
  const { route } = actor;
  if (!route.length || !isPositive(seconds) || !isPositive(tilesPerSecond)) {
    return actor;
  }

  let position = actor.position;
  let budget = seconds * tilesPerSecond;
  let reached = 0;
  for (; reached < route.length; reached++) {
    const target = cellCenter(route[reached]);
    const dx = target.x - position.x;
    const dy = target.y - position.y;
    const distance = Math.hypot(dx, dy);
    if (distance > budget + ARRIVAL_TOLERANCE) {
      const share = budget / distance;
      position = { x: position.x + dx * share, y: position.y + dy * share };
      break;
    }
    position = target;
    budget = Math.max(0, budget - distance);
  }
  return { position, route: route.slice(reached) };
}
