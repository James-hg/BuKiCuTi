/** How long the view takes to move in on a door. */
export const TRANSITION_SECONDS = 0.25;
/** Frame times summing this close to the end count as the end. */
const TOLERANCE = 1e-9;

/** Eased progress 0 to 1 after `elapsed` seconds. Reaches exactly 1. */
export function transitionShare(elapsed: number): number {
  // A bad clock must never strand the player between two rooms.
  if (!Number.isFinite(elapsed)) return 1;
  if (elapsed >= TRANSITION_SECONDS - TOLERANCE) return 1;
  const t = Math.max(0, elapsed / TRANSITION_SECONDS);
  return t * t * (3 - 2 * t);
}
