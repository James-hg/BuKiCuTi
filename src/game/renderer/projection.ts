import type { Point } from "../types";

/** A tile is a 96×48 diamond in projected pixels. */
const HALF_TILE_WIDTH = 48;
const HALF_TILE_HEIGHT = 24;

/** World tiles → projected pixels, before any camera offset or zoom. */
export function project(world: Point): Point {
  return {
    x: (world.x - world.y) * HALF_TILE_WIDTH,
    y: (world.x + world.y) * HALF_TILE_HEIGHT,
  };
}

/** Projected pixels → world tiles. */
export function unproject(px: Point): Point {
  const across = px.x / (2 * HALF_TILE_WIDTH);
  const down = px.y / (2 * HALF_TILE_HEIGHT);
  return { x: across + down, y: down - across };
}
