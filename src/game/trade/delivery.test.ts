import { expect, it } from "vitest";
import { suppliers } from "../content/suppliers";
import { conditionOf } from "../kitchen/food";
import { unpack } from "./delivery";
import { OrderBook } from "./orderBook";
import { quote } from "./quote";

const [harbour, valley] = suppliers;
const fromHarbour = new OrderBook().place(
  harbour,
  quote(harbour, { "harbour-mushrooms-500g": 2, "harbour-mushrooms-2kg": 1, "harbour-napa-cabbage-1kg": 1 })!,
  420,
);

it("makes one lot of every line, with where it came from and what it cost", () => {
  const portions = unpack(fromHarbour, harbour, 540);
  expect(portions.map(({ lot, grams, wear }) => [lot.id, grams, lot.costCents, wear])).toEqual([
    ["order-1/harbour-mushrooms-500g", 1000, 800, 0],
    ["order-1/harbour-mushrooms-2kg", 2000, 1400, 0],
    ["order-1/harbour-napa-cabbage-1kg", 1000, 300, 0],
  ]);
  expect(portions[0].lot).toMatchObject({ foodId: "mushrooms", supplierId: "harbour", orderId: "order-1", grams: 1000, arrivedAt: 540 });
});

it("counts the time it stood at the door", () => {
  const [mushrooms, , cabbage] = unpack(fromHarbour, harbour, 540 + 400);
  expect([mushrooms, cabbage].map(({ wear }) => wear)).toEqual([4000, 4000]);
  expect([mushrooms, cabbage].map(conditionOf)).toEqual(["Spoiled", "Fair"]);
});

it("starts Standard goods a quarter of the way to spoiling", () => {
  const order = new OrderBook().place(valley, quote(valley, { "valley-mushrooms-500g": 1, "valley-napa-cabbage-1kg": 1 })!, 420);
  expect(unpack(order, valley, 900).map(({ wear }) => wear)).toEqual([1000, 2000]);
});
