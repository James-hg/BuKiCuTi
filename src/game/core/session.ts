import { street } from "../content/scenes";
import type { Actor, Cell, ObjectId, Scene } from "../types";
import { cellCenter } from "../world/grid";
import { nearbySite } from "../world/interaction";
import { advance } from "../world/motion";
import { retarget } from "../world/retarget";

/** Walking pace, per second of active play. */
const TILES_PER_SECOND = 3;

/** What the player can ask for. Later tickets add commands with their callers. */
export type Command =
  | Readonly<{ type: "walk"; goal: Cell }>
  | Readonly<{ type: "approach"; id: ObjectId }>
  | Readonly<{ type: "interact" }>;

export type Session = {
  readonly scene: Scene;
  /** A new object whenever the actor moves or takes a route. */
  readonly actor: Readonly<Actor>;
  /**
   * False when nothing could be done: the goal cannot be reached, the scene has
   * no such site, or there is nothing to use here. The actor carries on as before.
   */
  dispatch(command: Command): boolean;
  /** Moves the world on by `seconds` of active play. */
  tick(seconds: number): void;
};

/** A new game: the shopkeeper standing at the street's spawn. */
export function createSession(): Session {
  const scene = street;
  let actor: Actor = { position: cellCenter(scene.spawn), route: [] };

  const walk = (goal: Cell): boolean => {
    const next = retarget(scene, actor, goal);
    if (!next) return false;
    // At rest on the goal already: keep the same object, nothing changed.
    if (next.route.length || actor.route.length) actor = next;
    return true;
  };

  return {
    scene,
    get actor() {
      return actor;
    },
    dispatch(command) {
      switch (command.type) {
        case "walk":
          return walk(command.goal);
        case "approach": {
          const site = scene.sites.find(({ id }) => id === command.id);
          return site ? walk(site.approach) : false;
        }
        case "interact":
          return nearbySite(scene, actor) !== null;
      }
    },
    tick(seconds) {
      actor = advance(actor, seconds, TILES_PER_SECOND);
    },
  };
}
