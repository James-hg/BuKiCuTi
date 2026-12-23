import { expect, it } from "vitest";
import { Cashbook } from "./cashbook";

const order = (id: string, cents: number) => ({ id, at: 430, reason: "order" as const, cents });

it("opens with the starting cash", () => {
  const book = new Cashbook(4000, 420);
  expect(book.balanceCents).toBe(4000);
  expect(book.entries).toEqual([{ id: "opening", at: 420, reason: "opening", cents: 4000 }]);
});

it("can afford its last cent and no more", () => {
  const book = new Cashbook(4000, 420);
  expect([0, 4000, 4001].map((cents) => book.canAfford(cents))).toEqual([true, true, false]);
  book.record(order("order-1", -4000));
  expect(book.balanceCents).toBe(0);
  expect([0, 1].map((cents) => book.canAfford(cents))).toEqual([true, false]);
});

it("refuses to write the same entry twice", () => {
  const book = new Cashbook(4000, 420);
  book.record(order("order-1", -400));
  expect(() => book.record(order("order-1", -400))).toThrow("order-1 is already in the book");
  expect(book.balanceCents).toBe(3600);
});

it("never changes a list it has handed out", () => {
  const book = new Cashbook(4000, 420);
  const before = book.entries;
  book.record(order("order-1", -400));
  expect(before).toHaveLength(1);
});
