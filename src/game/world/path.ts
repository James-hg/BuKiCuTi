import type { Cell, Scene } from "../types";

/** North, east, south, west. This order decides between equally short routes. */
const DIRECTIONS: readonly Cell[] = [
  { x: 0, y: -1 },
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
];

type Visit = { cell: Cell; previous: Visit | null };

/** A whole tile inside the scene that the fixture does not block. */
export function isWalkable(scene: Scene, { x, y }: Cell): boolean {
  return (
    Number.isInteger(x) &&
    Number.isInteger(y) &&
    x >= 0 &&
    y >= 0 &&
    x < scene.size.width &&
    y < scene.size.height &&
    !scene.blocked.some((cell) => cell.x === x && cell.y === y)
  );
}

/**
 * A shortest four-way route, as the cells after `start` through `goal`. Empty
 * when already there. Null when either end is not walkable or no route exists.
 */
export function findPath(
  scene: Scene,
  start: Cell,
  goal: Cell,
): Cell[] | null {
  if (!isWalkable(scene, start) || !isWalkable(scene, goal)) return null;

  const key = ({ x, y }: Cell) => `${x},${y}`;
  const target = key(goal);
  const seen = new Set([key(start)]);
  const queue: Visit[] = [{ cell: start, previous: null }];

  // The loop also visits entries pushed while it runs: breadth-first order.
  for (const visit of queue) {
    if (key(visit.cell) === target) return trace(visit);
    for (const step of DIRECTIONS) {
      const cell = { x: visit.cell.x + step.x, y: visit.cell.y + step.y };
      if (seen.has(key(cell)) || !isWalkable(scene, cell)) continue;
      seen.add(key(cell));
      queue.push({ cell, previous: visit });
    }
  }
  return null;
}

/** The cells leading to `end`, without the one the search started on. */
function trace(end: Visit): Cell[] {
  const path: Cell[] = [];
  for (let visit = end; visit.previous; visit = visit.previous) {
    path.push(visit.cell);
  }
  return path.reverse();
}
