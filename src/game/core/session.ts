import { starterFridge, type FridgeView } from "../content/fridge";
import { shop, street } from "../content/scenes";
import type { Actor, Cell, ObjectId, Scene, SceneId } from "../types";
import { cellCenter } from "../world/grid";
import { nearbySite } from "../world/interaction";
import { advance } from "../world/motion";
import { retarget } from "../world/retarget";
import { putBack, take, type Carried, type Stock } from "./stock";

/** Walking pace, per second of active play. */
const TILES_PER_SECOND = 3;

const SCENES: Record<SceneId, Scene> = { street, shop };

/** Where the shopkeeper stands on coming into each scene. */
const ARRIVAL: Record<SceneId, Cell> = {
  shop: shop.spawn,
  // Back on the mat outside the door, not at the start of the game.
  street: street.sites.find(({ id }) => id === "entry")!.approach,
};

/** Where using `site` leads, or null if it is not a way through. */
export function transitionTarget(
  scene: SceneId,
  site: ObjectId,
): SceneId | null {
  if (scene === "street" && site === "entry") return "shop";
  if (scene === "shop" && site === "exit") return "street";
  return null;
}

/** What the player can ask for. Later tickets add commands with their callers. */
export type Command =
  | Readonly<{ type: "walk"; goal: Cell }>
  | Readonly<{ type: "approach"; id: ObjectId }>
  | Readonly<{ type: "interact" }>
  | Readonly<{ type: "closeFridge" }>
  /** `shelf` is its label, here and in `putBack`. */
  | Readonly<{ type: "take"; shelf: string; lotId: string; grams: number }>
  | Readonly<{ type: "putBack"; shelf: string }>
  | Readonly<{ type: "arrive" }>;

export type Session = {
  /** Changes on `arrive`. */
  readonly scene: Scene;
  /**
   * The scene being entered, from `interact` until `arrive`. Meanwhile every
   * other command is refused and nobody moves. The caller decides how long.
   */
  readonly destination: SceneId | null;
  /**
   * What the fridge holds while its door is open, else null. Meanwhile only
   * `closeFridge`, `take` and `putBack` are taken and nobody moves.
   */
  readonly fridge: FridgeView | null;
  /** What is in hand, wherever the shopkeeper goes with it. */
  readonly carried: Carried | null;
  /** A new object whenever the actor moves or takes a route. */
  readonly actor: Readonly<Actor>;
  /**
   * False when nothing could be done: the goal cannot be reached, the scene has
   * no such site, there is nothing to use here, a move between scenes is under
   * way or there is none to complete, the fridge is open or there is none to
   * close, or stock cannot be moved as asked (see `take` and `putBack`, which
   * also need the fridge open). The actor carries on as before.
   */
  dispatch(command: Command): boolean;
  /** Moves the world on by `seconds` of active play. */
  tick(seconds: number): void;
};

/** A new game: the shopkeeper standing at the street's spawn. */
export function createSession(): Session {
  let scene = street;
  let actor: Actor = { position: cellCenter(scene.spawn), route: [] };
  let destination: SceneId | null = null;
  /** The shelves and the hand, kept for the whole game. */
  let stock: Stock = { fridge: starterFridge, carried: null };
  let open = false;

  const walk = (goal: Cell): boolean => {
    const next = retarget(scene, actor, goal);
    if (!next) return false;
    // At rest on the goal already: keep the same object, nothing changed.
    if (next.route.length || actor.route.length) actor = next;
    return true;
  };

  /** Uses the site in reach: opens the fridge or sets off through a door. */
  const interact = (): boolean => {
    const site = nearbySite(scene, actor);
    if (!site) return false;
    if (site.id === "fridge") open = true;
    else destination = transitionTarget(scene.id, site.id);
    return open || destination !== null;
  };

  /** Keeps the outcome of a move of stock, unless it was refused. */
  const restock = (next: Stock | null): boolean => {
    if (!next) return false;
    stock = next;
    return true;
  };

  /** All that can be asked for while the fridge is open. */
  const atShelves = (command: Command): boolean => {
    switch (command.type) {
      case "closeFridge":
        open = false;
        return true;
      case "take":
        return restock(take(stock, command.shelf, command.lotId, command.grams));
      case "putBack":
        return restock(putBack(stock, command.shelf));
      default:
        return false;
    }
  };

  const arrive = (): boolean => {
    if (!destination) return false;
    scene = SCENES[destination];
    actor = { position: cellCenter(ARRIVAL[destination]), route: [] };
    destination = null;
    return true;
  };

  return {
    get scene() {
      return scene;
    },
    get destination() {
      return destination;
    },
    get fridge() {
      return open ? stock.fridge : null;
    },
    get carried() {
      return stock.carried;
    },
    get actor() {
      return actor;
    },
    dispatch(command) {
      if (destination) return command.type === "arrive" && arrive();
      if (open) return atShelves(command);
      switch (command.type) {
        case "walk":
          return walk(command.goal);
        case "approach": {
          const site = scene.sites.find(({ id }) => id === command.id);
          return site ? walk(site.approach) : false;
        }
        case "interact":
          return interact();
        case "closeFridge": // already shut
        case "take": // the fridge is shut
        case "putBack":
        case "arrive": // nowhere pending
          return false;
      }
    },
    tick(seconds) {
      if (!destination && !open) actor = advance(actor, seconds, TILES_PER_SECOND);
    },
  };
}
