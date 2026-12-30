import type { FoodId } from "./foods";

/** Who sells ingredients, and for how much. Trial values, not owner decisions. */
export type Offer = Readonly<{
  id: string;
  foodId: FoodId;
  grams: number;
  priceCents: number;
}>;
export type Supplier = Readonly<{
  id: string;
  name: string;
  quality: "Fresh" | "Standard";
  leadMinutes: number;
  offers: readonly Offer[];
}>;

function supplier(details: Omit<Supplier, "offers">, ...offers: Offer[]): Supplier {
  return Object.freeze({
    ...details,
    offers: Object.freeze(offers.map((offer) => Object.freeze(offer))),
  });
}

// Offer ids differ between suppliers, so a basket only fits the one it was filled at.
export const suppliers: readonly Supplier[] = Object.freeze([
  supplier(
    { id: "harbour", name: "Riverside Produce", quality: "Fresh", leadMinutes: 120 },
    { id: "harbour-mushrooms-500g", foodId: "mushrooms", grams: 500, priceCents: 400 },
    { id: "harbour-mushrooms-2kg", foodId: "mushrooms", grams: 2000, priceCents: 1400 },
    { id: "harbour-napa-cabbage-1kg", foodId: "napaCabbage", grams: 1000, priceCents: 300 },
    { id: "harbour-beef-500g", foodId: "beef", grams: 500, priceCents: 1200 },
    { id: "harbour-onions-1kg", foodId: "onions", grams: 1000, priceCents: 150 },
    { id: "harbour-beef-bones-1kg", foodId: "beefBones", grams: 1000, priceCents: 300 },
  ),
  supplier(
    { id: "valley", name: "Valley Wholesale", quality: "Standard", leadMinutes: 480 },
    { id: "valley-mushrooms-500g", foodId: "mushrooms", grams: 500, priceCents: 325 },
    { id: "valley-mushrooms-2kg", foodId: "mushrooms", grams: 2000, priceCents: 1100 },
    { id: "valley-napa-cabbage-1kg", foodId: "napaCabbage", grams: 1000, priceCents: 240 },
    { id: "valley-beef-500g", foodId: "beef", grams: 500, priceCents: 960 },
    { id: "valley-onions-1kg", foodId: "onions", grams: 1000, priceCents: 120 },
    { id: "valley-beef-bones-1kg", foodId: "beefBones", grams: 1000, priceCents: 240 },
  ),
]);
