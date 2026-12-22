/** What a fridge holds, for showing. Nothing here moves stock yet. */
export type ShelfLot = Readonly<{ id: string; label: string; grams: number }>;
export type FridgeShelf = Readonly<{ label: string; lots: readonly ShelfLot[] }>;
export type FridgeView = Readonly<{
  name: string;
  actualC: number;
  targetC: number;
  shelves: readonly FridgeShelf[];
}>;

function shelf(label: string, ...lots: ShelfLot[]): FridgeShelf {
  return Object.freeze({
    label,
    lots: Object.freeze(lots.map((lot) => Object.freeze(lot))),
  });
}

/** Two lots of one ingredient, which stay apart under their own ids. */
export const starterFridge: FridgeView = Object.freeze({
  name: "Fridge 01",
  actualC: 3,
  targetC: 3,
  shelves: Object.freeze([
    shelf("Top shelf", { id: "mushroom-01", label: "Mushrooms", grams: 500 }),
    shelf("Lower shelf", { id: "mushroom-02", label: "Mushrooms", grams: 300 }),
  ]),
});
