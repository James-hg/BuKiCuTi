import { wearPerMinute, type Portion } from "../kitchen/food";
import type { Dish } from "../kitchen/stove";
import { wearTray, type Tray } from "../kitchen/tray";
import { ROOM_C } from "../content/newGame";
import { TEA } from "../content/story";
import type { Actor, Cell, Scene, SceneId, Site } from "../types";
import { cellCenter } from "./grid";
import { nearbySite } from "./interaction";
import { advance } from "./motion";
import { retarget } from "./retarget";

/** Walking pace, per second of active play. */
const TILES_PER_SECOND = 3;

export type ShopkeeperData = Readonly<{
  scene: SceneId;
  actor: Readonly<Actor>;
  hands: Portion | null;
  trays: readonly Tray[];
  dish: Dish | null;
  /** Missing from saves made before tea. */
  tea?: number;
}>;

/**
 * The player's character: where they are and what they carry. That is loose food,
 * or some trays, or one hot pot, or tea, and never two of these together.
 */
export class Shopkeeper {
  /** Loose food, from one lot at a time. */
  hands: Portion | null = null;
  trays: readonly Tray[] = [];
  dish: Dish | null = null;
  /** Cups of tea in the pot they carry. */
  tea = 0;
  /** A new object whenever they move or take a route. */
  actor: Readonly<Actor>;

  constructor(public scene: Scene) {
    this.actor = standingOn(scene.spawn);
  }

  get emptyHanded(): boolean {
    return !this.hands && !this.trays.length && !this.dish && !this.tea;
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

  /** Food in hand is at room temperature. */
  passMinute(): void {
    const wear = wearPerMinute(ROOM_C);
    const { hands, trays, dish } = this;
    if (hands) this.hands = { ...hands, wear: hands.wear + wear };
    if (trays.length) this.trays = trays.map((tray) => wearTray(tray, wear));
    if (dish) this.dish = { ...dish, tray: wearTray(dish.tray, wear) };
  }

  save(): ShopkeeperData {
    const { scene, actor, hands, trays, dish, tea } = this;
    return { scene: scene.id, actor, hands, trays, dish, tea };
  }

  load({ actor, hands, trays, dish, tea = 0 }: ShopkeeperData, scene: Scene): void {
    if (!Number.isInteger(tea) || tea < 0 || tea > TEA.cups) throw new Error("Damaged tea");
    this.tea = tea;
    this.scene = scene;
    this.actor = actor;
    this.hands = hands;
    this.trays = trays;
    this.dish = dish;
  }
}

const standingOn = (cell: Cell): Actor => ({ position: cellCenter(cell), route: [] });
