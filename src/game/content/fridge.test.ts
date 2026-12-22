import { describe, expect, it } from "vitest";
import { starterFridge } from "./fridge";

/** Every object reachable from `value`, itself included. */
function objectsIn(value: unknown): object[] {
  if (typeof value !== "object" || value === null) return [];
  return [value, ...Object.values(value).flatMap(objectsIn)];
}

describe("starterFridge", () => {
  it("is Fridge 01, holding its target of 3°C", () => {
    expect(starterFridge).toMatchObject({ name: "Fridge 01", actualC: 3, targetC: 3 });
  });

  it("keeps two mushroom lots apart, one on each shelf", () => {
    expect(starterFridge.shelves).toEqual([
      { label: "Top shelf", lots: [{ id: "mushroom-01", label: "Mushrooms", grams: 500 }] },
      { label: "Lower shelf", lots: [{ id: "mushroom-02", label: "Mushrooms", grams: 300 }] },
    ]);
  });

  it("is frozen all the way down", () => {
    const objects = objectsIn(starterFridge);
    // The fridge, its shelf list, two shelves, two lot lists and two lots.
    expect(objects).toHaveLength(8);
    expect(objects.every((object) => Object.isFrozen(object))).toBe(true);
  });
});
