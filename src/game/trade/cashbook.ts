/** Money in is positive, money out is negative. */
export type CashEntry = Readonly<{
  id: string;
  at: number;
  reason: "opening" | "order" | "sale" | "cafe" | "tea";
  cents: number;
}>;

/** Every cent in and out. The balance is always the sum of the entries. */
export class Cashbook {
  private list: CashEntry[] = [];

  constructor(openingCents: number, at: number) {
    this.record({ id: "opening", at, reason: "opening", cents: openingCents });
  }

  get entries(): readonly CashEntry[] {
    return this.list;
  }

  get balanceCents(): number {
    return this.list.reduce((sum, { cents }) => sum + cents, 0);
  }

  canAfford(cents: number): boolean {
    return cents <= this.balanceCents;
  }

  record(entry: CashEntry): void {
    if (this.list.some(({ id }) => id === entry.id)) {
      throw new Error(`Cash entry ${entry.id} is already in the book`);
    }
    this.list = [...this.list, entry];
  }

  load(entries: readonly CashEntry[]): void {
    this.list = [...entries];
  }
}
