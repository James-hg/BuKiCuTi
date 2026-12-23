import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { CarriedItem } from "./CarriedItem";

// Its place, and clicks passing through it, are checked in a browser.
it("says what is in hand and how much", () => {
  const html = renderToStaticMarkup(
    <CarriedItem
      carried={{ lotId: "mushroom-01", label: "Mushrooms", grams: 200 }}
    />,
  );
  expect(html).toMatch(/^<p[^>]*>Carrying Mushrooms · 200 g<\/p>$/);
});
