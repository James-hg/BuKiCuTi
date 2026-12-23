import type { Portion } from "./food";

/** Anywhere food can be put: a fridge shelf, the delivery crate, the bin. */
export class Storage {
  private portions: Portion[] = [];

  constructor(
    readonly id: string,
    readonly name: string,
    /** Null for no limit. */
    readonly limitGrams: number | null = null,
  ) {}

  get contents(): readonly Portion[] {
    return this.portions;
  }

  get grams(): number {
    return this.portions.reduce((sum, { grams }) => sum + grams, 0);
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

  wearBy(amount: number): void {
    this.portions = this.portions.map((each) => ({ ...each, wear: each.wear + amount }));
  }
}

export const join = (a: Portion, b: Portion): Portion => ({
  lot: a.lot,
  grams: a.grams + b.grams,
  wear: Math.max(a.wear, b.wear),
});
