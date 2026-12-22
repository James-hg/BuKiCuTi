import { street } from "../content/scenes";
import type { Actor, Cell, Scene } from "../types";
import { cellCenter, toCell } from "../world/grid";
import { advance } from "../world/motion";
import { findPath } from "../world/path";

/** Walking pace, per second of active play. */
const TILES_PER_SECOND = 3;

/** What the player can ask for. Later tickets add commands with their callers. */
export type Command = Readonly<{ type: "walk"; goal: Cell }>;

export type Session = {
  readonly scene: Scene;
  /** A new object whenever the actor moves or takes a route. */
  readonly actor: Readonly<Actor>;
  dispatch(command: Command): void;
  /** Moves the world on by `seconds` of active play. */
  tick(seconds: number): void;
};

/** A new game: the shopkeeper standing at the street's spawn. */
export function createSession(): Session {
  const scene = street;
  let actor: Actor = { position: cellCenter(scene.spawn), route: [] };

  return {
    scene,
    get actor() {
      return actor;
    },
    dispatch({ goal }) {
      // Changing course mid-walk arrives with S1-006. Until then, finish first.
      if (actor.route.length) return;
      const route = findPath(scene, toCell(actor.position), goal);
      // Null is unreachable and empty is already there: neither moves anyone.
      if (route?.length) actor = { position: actor.position, route };
    },
    tick(seconds) {
      actor = advance(actor, seconds, TILES_PER_SECOND);
    },
  };
}
