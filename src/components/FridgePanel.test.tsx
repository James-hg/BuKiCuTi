import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { starterFridge, type FridgeView } from "../game/content/fridge";
import { FridgePanel } from "./FridgePanel";

// Opening, closing and focus need a real dialog: those are checked in a browser.
const render = (fridge: FridgeView) =>
  renderToStaticMarkup(<FridgePanel fridge={fridge} onClose={() => {}} />);

/** The text of each element of one tag, in order. */
const texts = (html: string, tag: string) =>
  [...html.matchAll(new RegExp(`<${tag}[^>]*>(.*?)</${tag}>`, "g"))].map(
    ([, inner]) => inner.replace(/<[^>]+>/g, "|").split("|").filter(Boolean),
  );

describe("FridgePanel", () => {
  const html = render(starterFridge);

  it("is a dialog named by its heading, opened only by the browser", () => {
    const labelledBy = html.match(/<dialog[^>]*aria-labelledby="([^"]+)"/)![1];
    expect(html).toMatch(new RegExp(`<h2 id="${labelledBy}"[^>]*>Fridge 01</h2>`));
    expect(html).not.toMatch(/<dialog[^>]*\sopen(=|\s|>)/);
  });

  it("shows both temperatures and the open door", () => {
    expect(texts(html, "p")[0]).toEqual(["Actual 3°C", "Target 3°C", "Door open"]);
  });

  it("lists each shelf's lots with their weight", () => {
    expect(texts(html, "h3").flat()).toEqual(["Top shelf", "Lower shelf"]);
    expect(texts(html, "li")).toEqual([
      ["Mushrooms", "500 g"],
      ["Mushrooms", "300 g"],
    ]);
  });

  it("keeps two lots of the same name as two rows", () => {
    const fridge: FridgeView = {
      ...starterFridge,
      shelves: [
        {
          label: "Top shelf",
          lots: [
            { id: "tofu-01", label: "Tofu", grams: 200 },
            { id: "tofu-02", label: "Tofu", grams: 200 },
          ],
        },
      ],
    };
    expect(texts(render(fridge), "li")).toEqual([
      ["Tofu", "200 g"],
      ["Tofu", "200 g"],
    ]);
  });

  it("says Empty for a shelf with nothing on it, with no list", () => {
    const bare = render({ ...starterFridge, shelves: [{ label: "Door shelf", lots: [] }] });
    expect(texts(bare, "h3").flat()).toEqual(["Door shelf"]);
    expect(texts(bare, "p")[1]).toEqual(["Empty"]);
    expect(bare).not.toContain("<ul");
    expect(html).not.toContain("Empty");
  });

  it("has one button, Close door, that submits nothing", () => {
    expect(texts(html, "button")).toEqual([["Close door"]]);
    expect(html).toMatch(/<button type="button"/);
  });
});
