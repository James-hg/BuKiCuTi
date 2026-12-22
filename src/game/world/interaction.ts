import type { Actor, Scene, Site } from "../types";
import { cellCenter } from "./grid";

/**
 * The site the actor can use: they must be at rest, exactly in the middle of
 * its approach cell. Passing over it on the way elsewhere does not count.
 */
export function nearbySite(scene: Scene, actor: Readonly<Actor>): Site | null {
  if (actor.route.length) return null;
  const { x, y } = actor.position;
  // `advance` snaps on arrival, so an actor at rest matches a center exactly.
  const site = scene.sites.find(({ approach }) => {
    const center = cellCenter(approach);
    return center.x === x && center.y === y;
  });
  return site ?? null;
}
