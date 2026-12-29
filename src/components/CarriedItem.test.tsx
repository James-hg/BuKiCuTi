import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { Game } from "../game/core/game";
import { mushrooms } from "../game/kitchen/lot.fake";
import { CarriedItem } from "./CarriedItem";
import { tray } from "./TrayList.fake";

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

const holding = (held: Partial<typeof base>) =>
  renderToStaticMarkup(<CarriedItem game={{ ...base, ...held }} />);

it("lists trays by pot and condition", () => {
  const trays = [tray("a", "house"), tray("b", "garden"), tray("c", "garden")];
  expect(holding({ trays })).toContain("Carrying 3 trays · Garden pot × 2, Fresh · House pot, Fresh");
  expect(holding({ trays: [tray("a", "garden", 4000)] })).toContain("Carrying 1 tray · Garden pot, Fair");
});

it.each([
  [false, 0, "Carrying a hot House pot"],
  [true, 0, "Carrying an overdone House pot · For the bin"],
  [false, 3000, "Carrying a spoiled House pot · For the bin"],
])("says how a hot pot is, overdone %s at %i wear", (overdone, wear, words) => {
  expect(holding({ dish: { tray: tray("a", "house", wear), overdone } })).toContain(`>${words}</p>`);
});
