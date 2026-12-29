import type { Need } from "../content/menu";
import { conditionOf, type Portion } from "./food";
import { trayGrams, wearTray, type Tray } from "./tray";

export type StorageData = Readonly<{ contents: readonly Portion[]; trays: readonly Tray[] }>;

/** Anywhere food can be put: a fridge shelf, the prep island, the bin. */
export class Storage {
  private portions: readonly Portion[] = [];
  private ready: readonly Tray[] = [];

  constructor(
    readonly id: string,
    readonly name: string,
    /** Null for no limit. */
    readonly limitGrams: number | null = null,
  ) {}

  /** Loose food. */
  get contents(): readonly Portion[] {
    return this.portions;
  }

  get trays(): readonly Tray[] {
    return this.ready;
  }

  get grams(): number {
    const loose = this.portions.reduce((sum, { grams }) => sum + grams, 0);
    return this.ready.reduce((sum, tray) => sum + trayGrams(tray), loose);
  }

  hasRoomFor(grams: number): boolean {
    return this.limitGrams === null || this.grams + grams <= this.limitGrams;
  }

  find(lotId: string): Portion | undefined {
    return this.portions.find(({ lot }) => lot.id === lotId);
  }

  /** Food from the same lot joins into one portion, as worn as the worse half. */
  add(portion: Portion): void {
    const here = this.find(portion.lot.id);
    if (!here) {
      this.portions = [...this.portions, portion];
      return;
    }
    const joined = join(here, portion);
    this.portions = this.portions.map((other) => (other === here ? joined : other));
  }

  /** Takes `grams` out of a portion that has at least that much. */
  remove(portion: Portion, grams: number): Portion {
    const left = portion.grams - grams;
    this.portions = this.portions.flatMap((other) => {
      if (other !== portion) return [other];
      return left > 0 ? [{ ...portion, grams: left }] : [];
    });
    return { ...portion, grams };
  }

  /**
   * Weighs out what is needed from the loose food, the oldest first and nothing
   * spoiled. Null, with nothing taken, if there is too little of any of it.
   */
  weighOut(needs: readonly Need[]): Portion[] | null {
    if (missingFood(this.portions, needs).length) return null;
    return needs.flatMap((need) => {
      let wanted = need.grams;
      const oldestFirst = usable(this.portions, need).sort((a, b) => b.wear - a.wear);
      return oldestFirst.flatMap((portion) => {
        const grams = Math.min(wanted, portion.grams);
        wanted -= grams;
        return grams > 0 ? [this.remove(portion, grams)] : [];
      });
    });
  }

  addTray(tray: Tray): void {
    this.ready = [...this.ready, tray];
  }

  removeTray(tray: Tray): void {
    this.ready = this.ready.filter((other) => other !== tray);
  }

  wearBy(amount: number): void {
    this.portions = this.portions.map((each) => ({ ...each, wear: each.wear + amount }));
    this.ready = this.ready.map((tray) => wearTray(tray, amount));
  }

  save(): StorageData {
    return { contents: this.portions, trays: this.ready };
  }

  load({ contents, trays }: StorageData): void {
    this.portions = contents;
    this.ready = trays;
  }
}

/** The loose food there is for a need. Spoiled food does not count. */
const usable = (contents: readonly Portion[], { foodId }: Need): Portion[] =>
  contents.filter((each) => each.lot.foodId === foodId && conditionOf(each) !== "Spoiled");

/** What `contents` is short of to meet these needs, and by how much. */
export const missingFood = (contents: readonly Portion[], needs: readonly Need[]): Need[] =>
  needs.flatMap((need) => {
    const here = usable(contents, need).reduce((sum, { grams }) => sum + grams, 0);
    return here < need.grams ? [{ ...need, grams: need.grams - here }] : [];
  });

export const join = (a: Portion, b: Portion): Portion => ({
  lot: a.lot,
  grams: a.grams + b.grams,
  wear: Math.max(a.wear, b.wear),
});
