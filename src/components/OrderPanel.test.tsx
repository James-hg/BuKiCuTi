import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { STARTING_CASH_CENTS, suppliers } from "../game/content/suppliers";
import { OrderPanel } from "./OrderPanel";

// Choosing, ordering, closing and focus need a real dialog: those are checked
// in a browser.
const render = (cashCents: number) =>
  renderToStaticMarkup(
    <OrderPanel
      suppliers={suppliers}
      cashCents={cashCents}
      onPlace={() => {}}
      onClose={() => {}}
    />,
  );

/** The text of each element of one tag, in order. */
const texts = (html: string, tag: string) =>
  [...html.matchAll(new RegExp(`<${tag}[^>]*>(.*?)</${tag}>`, "g"))].map(
    ([, inner]) => inner.replace(/<[^>]+>/g, "|").split("|").filter(Boolean),
  );

describe("OrderPanel", () => {
  const html = render(STARTING_CASH_CENTS);

  it("is a dialog named by its heading, opened only by the browser", () => {
    const labelledBy = html.match(/<dialog[^>]*aria-labelledby="([^"]+)"/)![1];
    expect(html).toMatch(new RegExp(`<h2 id="${labelledBy}"[^>]*>Order ingredients</h2>`));
    expect(html).not.toMatch(/<dialog[^>]*\sopen(=|\s|>)/);
  });

  it("offers both suppliers as one choice, the first one taken", () => {
    expect(texts(html, "label")).toEqual([
      ["Harbour Produce", "Fresh · Arrives in 2 h"],
      ["Valley Wholesale", "Standard · Arrives in 8 h"],
    ]);
    const radios = html.match(/<input[^>]*>/g)!;
    expect(radios).toHaveLength(2);
    expect(radios.map((radio) => radio.includes("checked"))).toEqual([true, false]);
    expect(new Set(radios.map((radio) => radio.match(/name="([^"]+)"/)![1])).size).toBe(1);
  });

  it("shows each offer's size, price and price per 100 g", () => {
    expect(texts(html, "p").slice(0, 3)).toEqual([
      ["Mushrooms, 500 g", "$4.00", "$0.80 per 100 g"],
      ["Mushrooms, 2 kg", "$14.00", "$0.70 per 100 g"],
      ["Napa cabbage, 1 kg", "$3.00", "$0.30 per 100 g"],
    ]);
    expect(texts(html, "output").flat()).toEqual(["0", "0", "0"]);
  });

  it("names every stepper button after its offer, with nothing to take away yet", () => {
    const steps = html.match(/<button[^>]*aria-label="One [^"]+"[^>]*>/g)!;
    expect(steps.map((button) => button.match(/aria-label="([^"]+)"/)![1])).toEqual([
      "One fewer: Mushrooms, 500 g",
      "One more: Mushrooms, 500 g",
      "One fewer: Mushrooms, 2 kg",
      "One more: Mushrooms, 2 kg",
      "One fewer: Napa cabbage, 1 kg",
      "One more: Napa cabbage, 1 kg",
    ]);
    expect(steps.map((button) => button.includes('aria-disabled="true"'))).toEqual([
      true, false, true, false, true, false,
    ]);
  });

  it("shows the total, the cash and what would be left", () => {
    expect(texts(html, "dl")[0]).toEqual([
      "Total", "$0.00", "Cash", "$40.00", "Cash left", "$40.00",
    ]);
    expect(texts(render(5), "dd").flat()).toEqual(["$0.00", "$0.05", "$0.05"]);
  });

  it("holds Place order back with the reason, without taking it out of the tab order", () => {
    const button = html.match(/<button[^>]*aria-describedby="([^"]+)"[^>]*>Place order/)!;
    expect(button[0]).toContain('aria-disabled="true"');
    expect(html).not.toMatch(/<button[^>]*\sdisabled/);
    expect(html).toMatch(
      new RegExp(`<p id="${button[1]}"[^>]*role="status">Add packs to place an order.</p>`),
    );
  });

  it("has buttons that submit nothing", () => {
    const buttons = html.match(/<button[^>]*>/g)!;
    expect(buttons).toHaveLength(8);
    expect(buttons.every((button) => button.includes('type="button"'))).toBe(true);
  });
});
