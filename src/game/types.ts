import type { FridgeView } from "./content/fridge";
import type { Carried } from "./core/stock";

/**
 * Shared domain shapes. Point values are world tiles unless a name says pixels.
 * Coordinates grow east (x) and south (y). No Pixi types belong here.
 */
export type Point = Readonly<{ x: number; y: number }>;
/** Integer tile indices. A cell (x,y) covers [x,x+1) × [y,y+1). */
export type Cell = Point;
export type Size = Readonly<{ width: number; height: number }>;

export type SceneId = "street" | "shop";
export type ObjectId = "entry" | "exit" | "fridge" | "orders" | "crate" | "bin";
export type Site = { id: ObjectId; cell: Cell; approach: Cell; label: string };
export type Scene = {
  id: SceneId;
  size: Size;
  spawn: Cell;
  blocked: readonly Cell[];
  sites: readonly Site[];
};

/** `route` holds the cells still to visit, nearest first. */
export type Actor = { position: Point; route: readonly Cell[] };

/** What the DOM controls show. Sent only when one of these changes. */
export type UiSnapshot = Readonly<{
  scene: SceneId;
  prompt: Site | null;
  /** What the open fridge holds, or null while it is shut. */
  fridge: FridgeView | null;
  /** What is in hand, or null with empty hands. */
  carried: Carried | null;
}>;
