import { expect, it } from "vitest";
import { suppliers } from "../content/suppliers";
import { quote } from "./quote";

const [harbour, valley] = suppliers;

it("adds up packs, in the supplier's own order and without zeros", () => {
  const basket = { "harbour-napa-cabbage-1kg": 2, "harbour-mushrooms-2kg": 0, "harbour-mushrooms-500g": 3 };
  expect(quote(harbour, basket)).toEqual({
    lines: [
      { offerId: "harbour-mushrooms-500g", foodId: "mushrooms", packs: 3, grams: 1500, costCents: 1200 },
      { offerId: "harbour-napa-cabbage-1kg", foodId: "napaCabbage", packs: 2, grams: 2000, costCents: 600 },
    ],
    totalCents: 1800,
  });
});

it("quotes nothing for an empty basket", () => {
  expect(quote(harbour, {})).toEqual({ lines: [], totalCents: 0 });
  expect(quote(harbour, { "harbour-mushrooms-500g": 0 })).toEqual({ lines: [], totalCents: 0 });
});

it.each([-1, 0.5, NaN, Infinity, 100])("refuses %d packs", (packs) => {
  expect(quote(harbour, { "harbour-mushrooms-500g": packs })).toBeNull();
});

it("allows 99 packs, and nothing from another supplier", () => {
  expect(quote(harbour, { "harbour-mushrooms-500g": 99 })!.totalCents).toBe(39600);
  expect(quote(valley, { "harbour-mushrooms-500g": 1 })).toBeNull();
  expect(quote(harbour, { toString: 1 })).toBeNull();
});
