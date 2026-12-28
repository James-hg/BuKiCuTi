/** What the restaurant buys. Trial values, not owner decisions. */
export type Food = Readonly<{
  id: string;
  name: string;
  /** Wear it takes to spoil. A minute in a cold fridge adds 1. */
  keepsFor: number;
}>;

export const foods = {
  mushrooms: { id: "mushrooms", name: "Mushrooms", keepsFor: 4000 },
  napaCabbage: { id: "napaCabbage", name: "Napa cabbage", keepsFor: 8000 },
  beef: { id: "beef", name: "Sliced beef", keepsFor: 3000 },
  onions: { id: "onions", name: "Onions", keepsFor: 20000 },
  beefBones: { id: "beefBones", name: "Beef bones", keepsFor: 5000 },
} as const satisfies Record<string, Food>;

export type FoodId = keyof typeof foods;
