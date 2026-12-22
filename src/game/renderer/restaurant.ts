import { Polygon, type Container } from "pixi.js";
import table from "../../../public/art/sprites.json";
import { streetRestaurant } from "../content/scenes";
import type { Point } from "../types";
import { lit } from "./art";
import { raised } from "./ink";

/**
 * The painted door frame: from and to along its cell in tiles, height in px. It
 * stands on the wall line y = door.y + 1. The door's hit area uses the same.
 * tools/art/models.js paints the door to these numbers.
 */
export const DOOR_FRAME = { from: 0.08, to: 0.92, height: 84 } as const;

/** Width of one strip in projected px: half a tile. */
const STRIP = 48;
/** How high the parapet stands, in projected px. */
const PARAPET = 111;

/** A slice of the building that knows which points its walls and roof cover. */
export type RestaurantStrip = Container & { containsPoint(point: Point): boolean };

/**
 * The building's outline on screen: along the ground past the storefront and
 * east wall, and back along the parapet.
 */
function silhouette(): Polygon {
  const { x0: west, x1, y0: north, y1 } = streetRestaurant;
  const [east, south] = [x1 + 1, y1 + 1];
  return new Polygon([
    raised(west, south),
    raised(east, south),
    raised(east, north),
    raised(east, north, PARAPET),
    raised(west, north, PARAPET),
    raised(west, south, PARAPET),
  ]);
}

/**
 * The restaurant's one picture cut into vertical strips, `building-<k>` starting
 * at x = 48k, so a character can pass in front of one wall and behind another.
 * Each comes with the depth it sorts at.
 */
export function drawRestaurant(): { depth: number; art: RestaurantStrip }[] {
  const [left, , width] = table.sprites.restaurant.crop;
  const outline = silhouette();
  return Array.from({ length: width / STRIP }, (_, i) => {
    const from = left + i * STRIP;
    const k = from / STRIP;
    const art = Object.assign(lit("restaurant", { x: from - left, width: STRIP }), {
      // Sprites would report a hit anywhere on their rectangle.
      containsPoint: ({ x, y }: Point) =>
        x >= from && x < from + STRIP && outline.contains(x, y),
    });
    art.label = `building-${k}`;
    // The foot y of the cells whose wall the strip shows: the storefront's
    // west of the corner (k < 4), the east wall's past it.
    const depth = 24 * (k < 4 ? Math.max(k, -2) + 14 : 21 - Math.min(k, 7));
    return { depth, art };
  });
}
