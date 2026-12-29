import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { Game } from "../game/core/game";
import { mushrooms } from "../game/kitchen/lot.fake";
import { CarriedItem } from "./CarriedItem";

const base = new Game().snapshot();
// Its place, and clicks passing through it, are checked in a browser.
const chip = (grams: number, wear = 0) =>
  renderToStaticMarkup(<CarriedItem game={{ ...base, hands: mushrooms(grams, wear) }} />);

it("says what is in hand, how much, and how it has kept", () => {
  expect(chip(200)).toMatch(/^<p[^>]*>Carrying Mushrooms · 200 g · Fresh<\/p>$/);
});

it("is not there with empty hands", () => {
  expect(renderToStaticMarkup(<CarriedItem game={base} />)).toBe("");
});

it("says a heavy load in kilograms", () => {
  expect(chip(1250)).toContain("Carrying Mushrooms · 1.25 kg");
});

it.each([
  [1999, "Fresh"],
  [2000, "Fair"],
  [3999, "Fair"],
  [4000, "Spoiled"],
])("at %i wear says %s", (wear, condition) => {
  expect(chip(200, wear)).toContain(`· 200 g · ${condition}</p>`);
});
