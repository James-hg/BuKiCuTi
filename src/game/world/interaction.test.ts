import { describe, expect, it } from "vitest";
import { shop, street } from "../content/scenes";
import type { Actor, Cell } from "../types";
import { nearbySite } from "./interaction";

const at = (x: number, y: number, ...route: Cell[]): Actor => ({
  position: { x, y },
  route,
});

const [entry] = street.sites;

describe("nearbySite", () => {
  it("is the site whose approach the actor rests on", () => {
    expect(nearbySite(street, at(8.5, 7.5))).toBe(entry);
  });

  it.each(shop.sites)("finds the shop's $id from its approach", (site) => {
    const { x, y } = site.approach;
    expect(nearbySite(shop, at(x + 0.5, y + 0.5))).toBe(site);
  });

  it("ignores an actor passing over the approach", () => {
    expect(nearbySite(street, at(8.5, 7.5, { x: 9, y: 7 }))).toBeNull();
  });

  it.each([
    ["north", 8.5, 7.4],
    ["south", 8.5, 7.500001],
    ["west", 8.4, 7.5],
    ["east", 8.6, 7.5],
  ])("ignores an actor at rest just %s of center", (_, x, y) => {
    expect(nearbySite(street, at(x, y))).toBeNull();
  });

  it.each([
    ["beside the mat", 7.5, 7.5],
    ["behind it from the door", 8.5, 8.5],
    ["on the door cell itself", 8.5, 6.5],
    ["at spawn", 8.5, 10.5],
  ])("finds nothing %s", (_, x, y) => {
    expect(nearbySite(street, at(x, y))).toBeNull();
  });
});
