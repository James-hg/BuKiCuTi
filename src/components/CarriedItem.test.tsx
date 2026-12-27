import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { mushrooms } from "../game/kitchen/lot.fake";
import { CarriedItem } from "./CarriedItem";

// Its place, and clicks passing through it, are checked in a browser.
it("says what is in hand and how much", () => {
  const html = renderToStaticMarkup(<CarriedItem hands={mushrooms(200)} />);
  expect(html).toMatch(/^<p[^>]*>Carrying Mushrooms · 200 g<\/p>$/);
});

it("says a heavy load in kilograms", () => {
  const html = renderToStaticMarkup(<CarriedItem hands={mushrooms(1250)} />);
  expect(html).toContain("Carrying Mushrooms · 1.25 kg");
});
