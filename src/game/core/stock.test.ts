import { describe, expect, it } from "vitest";
import { starterFridge } from "../content/fridge";
import { putBack, take, type Stock } from "./stock";

const TOP = "Top shelf";
const LOWER = "Lower shelf";

const start: Stock = { fridge: starterFridge, carried: null };

/** Each shelf's lots as `id grams`, in order. */
const rows = ({ fridge }: Stock) =>
  fridge.shelves.map(({ lots }) => lots.map((lot) => `${lot.id} ${lot.grams}`));

const total = ({ fridge, carried }: Stock) =>
  fridge.shelves
    .flatMap(({ lots }) => lots)
    .reduce((sum, { grams }) => sum + grams, carried?.grams ?? 0);

/** The stock after a move that must be allowed. */
function after(stock: Stock | null): Stock {
  expect(stock).not.toBeNull();
  return stock!;
}

const holding = (grams: number) => after(take(start, TOP, "mushroom-01", grams));

describe("take", () => {
  it("shrinks that lot and leaves every other lot alone", () => {
    const stock = holding(200);
    expect(rows(stock)).toEqual([["mushroom-01 300"], ["mushroom-02 300"]]);
    expect(stock.carried).toEqual({
      lotId: "mushroom-01",
      label: "Mushrooms",
      grams: 200,
    });
    expect(stock.fridge.shelves[1]).toBe(starterFridge.shelves[1]);
  });

  it("removes the row when all of it is taken", () => {
    const stock = holding(500);
    expect(rows(stock)).toEqual([[], ["mushroom-02 300"]]);
    expect(stock.carried!.grams).toBe(500);
  });

  it("adds more of the lot already in hand", () => {
    const stock = after(take(holding(200), TOP, "mushroom-01", 50));
    expect(rows(stock)).toEqual([["mushroom-01 250"], ["mushroom-02 300"]]);
    expect(stock.carried!.grams).toBe(250);
  });

  it("adds from the same lot's other shelf", () => {
    const split = after(putBack(holding(200), LOWER));
    const some = after(take(split, TOP, "mushroom-01", 100));
    const more = after(take(some, LOWER, "mushroom-01", 200));
    expect(more.carried!.grams).toBe(300);
    expect(rows(more)).toEqual([["mushroom-01 200"], ["mushroom-02 300"]]);
  });

  it("refuses a second lot while carrying one", () => {
    expect(take(holding(200), LOWER, "mushroom-02", 50)).toBeNull();
  });

  it.each([0, -50, 0.5, 199.5, NaN, Infinity, 501])("refuses %s g", (grams) => {
    expect(take(start, TOP, "mushroom-01", grams)).toBeNull();
  });

  it.each([
    ["an unknown shelf", "Door shelf", "mushroom-01"],
    ["an unknown lot", TOP, "tofu-01"],
    ["a lot on another shelf", LOWER, "mushroom-01"],
  ])("refuses %s", (_, shelf, lotId) => {
    expect(take(start, shelf, lotId, 50)).toBeNull();
  });
});

describe("putBack", () => {
  it("merges into the lot's row on a shelf that still has it", () => {
    const stock = after(putBack(holding(200), TOP));
    expect(rows(stock)).toEqual([["mushroom-01 500"], ["mushroom-02 300"]]);
    expect(stock.carried).toBeNull();
  });

  it("starts a row with the same lot id on another shelf", () => {
    const stock = after(putBack(holding(200), LOWER));
    expect(rows(stock)).toEqual([
      ["mushroom-01 300"],
      ["mushroom-02 300", "mushroom-01 200"],
    ]);
    expect(stock.fridge.shelves[1].lots[1].label).toBe("Mushrooms");
  });

  it("fills a bare shelf again", () => {
    const stock = after(putBack(holding(500), TOP));
    expect(rows(stock)).toEqual([["mushroom-01 500"], ["mushroom-02 300"]]);
  });

  it("refuses empty hands", () => {
    expect(putBack(start, TOP)).toBeNull();
  });

  it("refuses an unknown shelf", () => {
    expect(putBack(holding(200), "Door shelf")).toBeNull();
  });
});

describe("any mix of moves", () => {
  const moves: ((stock: Stock) => Stock | null)[] = [
    ...[TOP, LOWER].flatMap((shelf) => [
      (stock: Stock) => putBack(stock, shelf),
      ...["mushroom-01", "mushroom-02"].flatMap((lotId) =>
        [50, 200, 350].map(
          (grams) => (stock: Stock) => take(stock, shelf, lotId, grams),
        ),
      ),
    ]),
  ];

  it("keeps every gram, and changes no earlier stock", () => {
    let stock = start;
    let made = 0;
    // A fixed scramble, so a failure can be repeated.
    for (let i = 0, seed = 1; i < 2000; i++) {
      seed = (seed * 48271) % 2147483647;
      const before = structuredClone(stock);
      const next = moves[seed % moves.length](stock);
      expect(stock).toEqual(before);
      if (!next) continue;
      stock = next;
      made++;
      expect(total(stock)).toBe(800);
      for (const lots of rows(stock)) {
        const ids = lots.map((row) => row.split(" ")[0]);
        expect(new Set(ids).size).toBe(ids.length);
      }
    }
    expect(made).toBeGreaterThan(200);
  });

  it("never touches the starting fridge", () => {
    after(putBack(holding(500), LOWER));
    expect(rows(start)).toEqual([["mushroom-01 500"], ["mushroom-02 300"]]);
  });
});
