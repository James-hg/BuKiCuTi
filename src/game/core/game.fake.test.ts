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

  it("adds only the spots the shop does not offer yet", () => {
    // As after S2-005, which puts the desk into shop.sites.
    const withDesk = { ...shop, sites: [...shop.sites, shopSpots.orders] };
    expect(ids(furnish(withDesk).sites)).toEqual(["exit", "fridge", "orders", "crate", "bin"]);
    expect(ids(furnish(furnishedShop).sites)).toEqual(ids(furnishedShop.sites));
  });
});
