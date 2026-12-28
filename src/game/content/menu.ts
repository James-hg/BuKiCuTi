import type { FoodId } from "./foods";

/** An amount of one food that a recipe or a tray calls for. */
export type Need = Readonly<{ foodId: FoodId; grams: number }>;
/** A hotpot the shop sells. Trial values, not owner decisions. */
export type MenuPot = Readonly<{
  id: string;
  name: string;
  priceCents: number;
  /** What goes on its tray. The broth is the same for all. */
  needs: readonly Need[];
  /** How a guest asks for it. */
  words: string;
}>;

const CABBAGE: Need = { foodId: "napaCabbage", grams: 250 };
const MUSHROOMS: Need = { foodId: "mushrooms", grams: 125 };
const BEEF: Need = { foodId: "beef", grams: 200 };

export const menu = {
  garden: {
    id: "garden", name: "Garden pot", priceCents: 700,
    needs: [CABBAGE],
    words: "Just greens in my pot today, please.",
  },
  mushroom: {
    id: "mushroom", name: "Mushroom pot", priceCents: 1000,
    needs: [CABBAGE, MUSHROOMS],
    words: "I'd love one with mushrooms. No meat for me.",
  },
  house: {
    id: "house", name: "House pot", priceCents: 1600,
    needs: [CABBAGE, MUSHROOMS, BEEF],
    words: "I'm starving. The one with everything, beef too!",
  },
} as const satisfies Record<string, MenuPot>;

export type PotId = keyof typeof menu;
export const potIds = Object.keys(menu) as PotId[];
export const isPotId = (id: string): id is PotId => Object.hasOwn(menu, id);

/** One batch of Grandpa's broth. */
export const brothNeeds: readonly Need[] = [
  { foodId: "onions", grams: 500 },
  { foodId: "beefBones", grams: 1000 },
];
export const BROTH_SERVINGS = 8;

/** The steps of the broth, in the order that works. */
export const brothSteps = ["brownOnions", "addBones", "addWater", "simmer"] as const;
export type BrothStep = (typeof brothSteps)[number];
