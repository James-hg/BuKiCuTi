import { describe, expect, it } from "vitest";
import { serviceSpots, shop, shopSpots } from "../content/scenes";
import { furnish, furnishedShop } from "./game.fake";

const ids = (sites: readonly { id: string }[]) => sites.map(({ id }) => id);
const all = [...shop.sites.slice(0, 2), ...Object.values(shopSpots), ...Object.values(serviceSpots)];

describe("the furnished shop", () => {
  it("offers every spot once, after the real shop's own", () => {
    expect(ids(furnishedShop.sites).toSorted()).toEqual(ids(all).toSorted());
    expect(furnishedShop.sites.slice(0, shop.sites.length)).toEqual(shop.sites);
    expect(furnishedShop.blocked).toBe(shop.blocked);
  });

  it("adds only the spots a shop does not offer yet", () => {
    const deskOnly = { ...shop, sites: shop.sites.slice(0, 3) };
    expect(ids(furnish(deskOnly).sites).toSorted()).toEqual(ids(all).toSorted());
    expect(furnish(furnishedShop).sites).toEqual(furnishedShop.sites);
  });
});
