import type { Portion } from "../kitchen/food";
import type { Actor, Cell, Scene, Site } from "../types";
import { cellCenter } from "./grid";
import { nearbySite } from "./interaction";
import { advance } from "./motion";
import { retarget } from "./retarget";

/** Walking pace, per second of active play. */
const TILES_PER_SECOND = 3;

/** The player's character: where they are and what they carry. */
export class Shopkeeper {
  /** Null with empty hands. They hold food from one lot at a time. */
  hands: Portion | null = null;
  /** A new object whenever they move or take a route. */
  actor: Readonly<Actor>;

  constructor(public scene: Scene) {
    this.actor = standingOn(scene.spawn);
  }

  /** What they can use from where they stand. */
  get site(): Site | null {
    return nearbySite(this.scene, this.actor);
  }

  /** False if there is no way there. */
  walkTo(goal: Cell): boolean {
    const next = retarget(this.scene, this.actor, goal);
    if (!next) return false;
    if (next.route.length || this.actor.route.length) this.actor = next;
    return true;
  }

  step(seconds: number): void {
    this.actor = advance(this.actor, seconds, TILES_PER_SECOND);
  }

  enter(scene: Scene, cell: Cell): void {
    this.scene = scene;
    this.actor = standingOn(cell);
  }
}

const standingOn = (cell: Cell): Actor => ({ position: cellCenter(cell), route: [] });
