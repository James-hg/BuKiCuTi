import { ROOM_C } from "../content/newGame";
import { Dishes, type DishesData } from "./dishes";
import { wearPerMinute } from "./food";
import type { Fridge, FridgeData } from "./fridge";
import { Recipe, type RecipeData } from "./recipe";
import { Storage, type StorageData } from "./storage";
import { Stove, type StoveData } from "./stove";

export type KitchenData = Readonly<{
  fridge: FridgeData;
  crate: StorageData;
  bin: StorageData;
  island: StorageData;
  used: StorageData;
  stove: StoveData;
  dishes: DishesData;
  recipe: RecipeData;
}>;

/** Everything in the restaurant that holds food, or cooks it. */
export class Kitchen {
  /** Food for the broth and the trays is weighed out from here. */
  readonly island = new Storage("island", "Prep island");
  /** What was cooked into broth or eaten, so that every gram is still known. */
  readonly used = new Storage("used", "Used");
  readonly stove = new Stove();
  readonly dishes = new Dishes();
  readonly recipe = new Recipe();

  constructor(
    readonly fridge: Fridge,
    /** Deliveries wait here until they are put away. */
    readonly crate: Storage,
    readonly bin: Storage,
  ) {}

  /** Everywhere food is kept for later. */
  get stores(): readonly Storage[] {
    return [...this.fridge.shelves, this.crate, this.island];
  }

  /** `now` is the minute that has just begun. */
  passMinute(now: number): void {
    this.fridge.passMinute();
    this.crate.wearBy(wearPerMinute(ROOM_C));
    this.island.wearBy(wearPerMinute(ROOM_C));
    this.stove.passMinute(now);
  }

  save(): KitchenData {
    const { fridge, crate, bin, island, used, stove, dishes, recipe } = this;
    return {
      fridge: fridge.save(),
      crate: crate.save(),
      bin: bin.save(),
      island: island.save(),
      used: used.save(),
      stove: stove.save(),
      dishes: dishes.save(),
      recipe: recipe.save(),
    };
  }

  load(data: KitchenData): void {
    this.fridge.load(data.fridge);
    this.crate.load(data.crate);
    this.bin.load(data.bin);
    this.island.load(data.island);
    this.used.load(data.used);
    this.stove.load(data.stove);
    this.dishes.load(data.dishes);
    this.recipe.load(data.recipe);
  }
}
