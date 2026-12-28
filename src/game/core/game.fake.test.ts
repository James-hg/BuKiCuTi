import { describe, expect, it } from "vitest";
import { shop, shopSpots } from "../content/scenes";
import { furnish, furnishedShop } from "./game.fake";

const ids = (sites: readonly { id: string }[]) => sites.map(({ id }) => id);

describe("the furnished shop", () => {
  it("offers every spot once, after the real shop's own", () => {
    expect(ids(furnishedShop.sites)).toEqual(["exit", "fridge", "orders", "crate", "bin"]);
    expect(furnishedShop.sites.slice(2)).toEqual(Object.values(shopSpots));
    expect(furnishedShop.blocked).toBe(shop.blocked);
  });

  it("adds only the spots a shop does not offer yet", () => {
    const deskOnly = { ...shop, sites: shop.sites.slice(0, 3) };
    expect(ids(furnish(deskOnly).sites)).toEqual(["exit", "fridge", "orders", "crate", "bin"]);
    // The real shop offers them all.
    expect(furnish(shop).sites).toEqual(shop.sites);
  });
});
