import { describe, expect, it } from "vitest";
import { STARTING_CASH_CENTS, suppliers, type Supplier } from "../content/suppliers";
import { placeOrder, quote, type Basket, type Books } from "./purchase";

const [harbour, valley] = suppliers;
const small = "harbour-mushrooms-500g";
const bulk = "harbour-mushrooms-2kg";
const cabbage = "harbour-napa-cabbage-1kg";

/** Frozen all the way down, so a function that writes to its input throws. */
function frozen<T>(value: T): T {
  if (typeof value === "object" && value !== null) {
    Object.values(value).forEach(frozen);
    Object.freeze(value);
  }
  return value;
}

const booksWith = (cashCents: number): Books => frozen({ cashCents, orders: [] });

/** The books after an order that must go through. */
function placed(books: Books, supplier: Supplier, basket: Basket, id: string): Books {
  const result = placeOrder(books, supplier, basket, id);
  if (!result.ok) throw new Error(`refused: ${result.reason}`);
  return result.books;
}

const spent = (books: Books) => books.orders.reduce((sum, order) => sum + order.totalCents, 0);

describe("quote", () => {
  it("adds up each line and the total", () => {
    expect(quote(harbour, frozen({ [small]: 3, [cabbage]: 2 }))).toEqual({
      lines: [
        { offerId: small, label: "Mushrooms", packs: 3, grams: 1500, costCents: 1200 },
        { offerId: cabbage, label: "Napa cabbage", packs: 2, grams: 2000, costCents: 600 },
      ],
      totalCents: 1800,
    });
  });

  it("keeps the supplier's order and drops zeros, however the basket was filled", () => {
    const lines = quote(harbour, { [cabbage]: 1, [bulk]: 0, [small]: 1 })!.lines;
    expect(lines.map((line) => line.offerId)).toEqual([small, cabbage]);
  });

  it("is nothing at all for an empty basket", () => {
    expect(quote(harbour, {})).toEqual({ lines: [], totalCents: 0 });
    expect(quote(harbour, { [small]: 0 })).toEqual({ lines: [], totalCents: 0 });
  });

  it("takes from 0 to 99 packs", () => {
    expect(quote(harbour, { [small]: 99 })!.totalCents).toBe(99 * 400);
  });
});

/** Baskets that break a rule, each beside a good line so only the fault counts. */
const invalid: [string, Basket][] = [
  ["an unknown offer", { [small]: 1, tofu: 1 }],
  ["an unknown offer with no packs", { [small]: 1, tofu: 0 }],
  ["the other supplier's offer", { [small]: 1, "valley-mushrooms-500g": 1 }],
  ["a negative count", { [small]: -1, [cabbage]: 1 }],
  ["a fraction of a pack", { [small]: 1.5 }],
  ["not a number", { [small]: Number.NaN }],
  ["no end of packs", { [small]: Number.POSITIVE_INFINITY }],
  ["100 packs", { [small]: 100 }],
  ["a count that is text", { [small]: "2" as unknown as number }],
];

describe("placeOrder", () => {
  const basket: Basket = frozen({ [small]: 2, [cabbage]: 1 });

  it("charges the total and keeps the order with its own prices", () => {
    expect(placed(booksWith(4000), harbour, basket, "a")).toEqual({
      cashCents: 2900,
      orders: [
        {
          id: "a",
          supplierId: "harbour",
          lines: [
            { offerId: small, label: "Mushrooms", packs: 2, grams: 1000, costCents: 800 },
            { offerId: cabbage, label: "Napa cabbage", packs: 1, grams: 1000, costCents: 300 },
          ],
          totalCents: 1100,
          leadMinutes: 120,
        },
      ],
    });
  });

  it("lets the last cent be spent", () => {
    expect(placed(booksWith(1100), harbour, basket, "a").cashCents).toBe(0);
  });

  it("refuses one cent over", () => {
    expect(placeOrder(booksWith(1099), harbour, basket, "a")).toEqual({
      ok: false,
      reason: "unaffordable",
    });
  });

  it.each<Basket>([{}, { [small]: 0, [cabbage]: 0 }])("calls %o empty", (nothing) => {
    expect(placeOrder(booksWith(4000), harbour, nothing, "a")).toEqual({
      ok: false,
      reason: "empty",
    });
  });

  it.each(invalid)("refuses %s", (_, wrong) => {
    expect(quote(harbour, wrong)).toBeNull();
    expect(placeOrder(booksWith(100_000), harbour, wrong, "a")).toEqual({
      ok: false,
      reason: "invalid",
    });
  });

  it("returns the same books for an id it already holds, whatever else it is given", () => {
    const books = frozen(placed(booksWith(4000), harbour, basket, "a"));
    for (const again of [basket, {}, { [small]: -1 }, { [bulk]: 99 }]) {
      const result = placeOrder(books, harbour, again, "a");
      expect(result).toEqual({ ok: true, books });
      expect(result.ok && result.books).toBe(books);
    }
  });

  it("charges twice for two ids", () => {
    const once = frozen(placed(booksWith(4000), harbour, basket, "a"));
    const twice = placed(once, harbour, basket, "b");
    expect(twice.cashCents).toBe(4000 - 2 * 1100);
    expect(twice.orders.map((order) => order.id)).toEqual(["a", "b"]);
    // The earlier books are as they were.
    expect(once.orders).toHaveLength(1);
    expect(once.cashCents).toBe(2900);
  });

  it("changes nothing when it refuses", () => {
    const books = booksWith(100);
    expect(placeOrder(books, harbour, basket, "a").ok).toBe(false);
    expect(books).toEqual({ cashCents: 100, orders: [] });
  });

  it("is not rewritten by a later price change", () => {
    const shop = structuredClone(harbour) as { offers: { priceCents: number }[] } & Supplier;
    const books = placed(booksWith(4000), shop, basket, "a");
    shop.offers[0].priceCents = 9999;
    expect(books.orders[0].lines[0].costCents).toBe(800);
    expect(books.orders[0].totalCents).toBe(1100);
  });

  it("never loses or makes a cent over a run of orders and refusals", () => {
    let books = booksWith(STARTING_CASH_CENTS);
    const attempts: [Supplier, Basket, string][] = [
      [harbour, { [bulk]: 1 }, "a"],
      [valley, { "valley-napa-cabbage-1kg": 3 }, "b"],
      [harbour, { [bulk]: 2 }, "c"], // too dear
      [harbour, { [bulk]: 1 }, "a"], // a repeat
      [valley, {}, "d"],
      [valley, { "valley-mushrooms-500g": 5 }, "e"],
      [harbour, { [small]: 1 }, "f"],
    ];
    for (const [supplier, wanted, id] of attempts) {
      const result = placeOrder(books, supplier, frozen(wanted), id);
      if (result.ok) books = frozen(result.books);
      expect(books.cashCents + spent(books)).toBe(STARTING_CASH_CENTS);
      expect(books.cashCents).toBeGreaterThanOrEqual(0);
    }
    expect(books.orders.map((order) => order.id)).toEqual(["a", "b", "e"]);
  });
});
