import { describe, expect, it } from "vitest";
import { STARTING_CASH_CENTS, suppliers } from "./suppliers";

/** Every object reachable from `value`, itself included. */
function objectsIn(value: unknown): object[] {
  if (typeof value !== "object" || value === null) return [];
  return [value, ...Object.values(value).flatMap(objectsIn)];
}

describe("suppliers", () => {
  it("are Harbour Produce and Valley Wholesale, at the trial prices", () => {
    const table = suppliers.map(({ name, quality, leadMinutes, offers }) => ({
      name,
      quality,
      leadMinutes,
      offers: offers.map(({ label, grams, priceCents }) => [label, grams, priceCents]),
    }));
    expect(table).toEqual([
      {
        name: "Harbour Produce",
        quality: "Fresh",
        leadMinutes: 120,
        offers: [
          ["Mushrooms", 500, 400],
          ["Mushrooms", 2000, 1400],
          ["Napa cabbage", 1000, 300],
        ],
      },
      {
        name: "Valley Wholesale",
        quality: "Standard",
        leadMinutes: 480,
        offers: [
          ["Mushrooms", 500, 325],
          ["Mushrooms", 2000, 1100],
          ["Napa cabbage", 1000, 240],
        ],
      },
    ]);
  });

  it("give every supplier and offer an id of its own", () => {
    const ids = suppliers.flatMap(({ id, offers }) => [id, ...offers.map((offer) => offer.id)]);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("are frozen all the way down", () => {
    const objects = objectsIn(suppliers);
    // The list, two suppliers, two offer lists and six offers.
    expect(objects).toHaveLength(11);
    expect(objects.every((object) => Object.isFrozen(object))).toBe(true);
  });

  it("start the player with $40.00", () => {
    expect(STARTING_CASH_CENTS).toBe(4000);
  });
});
