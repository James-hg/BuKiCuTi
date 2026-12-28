import { DISH_SETS } from "../content/service";

export type DishesData = Readonly<{ clean: number; dirty: number }>;

/** The shop's sets of bowls. Those neither clean nor dirty are in use. */
export class Dishes {
  clean = DISH_SETS;
  dirty = 0;

  use(): void {
    this.clean -= 1;
  }

  /** A set comes back from the table or the stove. */
  bringBack(): void {
    this.dirty += 1;
  }

  wash(): void {
    this.clean += this.dirty;
    this.dirty = 0;
  }

  save(): DishesData {
    return { clean: this.clean, dirty: this.dirty };
  }

  load({ clean, dirty }: DishesData): void {
    this.clean = clean;
    this.dirty = dirty;
  }
}
