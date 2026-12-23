import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { starterFridge, type FridgeView } from "../game/content/fridge";
import type { Carried } from "../game/core/stock";
import { FridgePanel, startingGrams, steppedGrams } from "./FridgePanel";

// Opening, closing, focus and the amount row need a real dialog: those are
// checked in a browser.
const render = (fridge: FridgeView, carried: Carried | null = null) =>
  renderToStaticMarkup(
    <FridgePanel
      fridge={fridge}
      carried={carried}
      onTake={() => {}}
      onPutBack={() => {}}
      onClose={() => {}}
    />,
  );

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
      ["Mushrooms", "500 g", "Take"],
      ["Mushrooms", "300 g", "Take"],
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
      ["Tofu", "200 g", "Take"],
      ["Tofu", "200 g", "Take"],
    ]);
  });

  it("says Empty for a shelf with nothing on it, with no list", () => {
    const bare = render({ ...starterFridge, shelves: [{ label: "Door shelf", lots: [] }] });
    expect(texts(bare, "h3").flat()).toEqual(["Door shelf"]);
    expect(texts(bare, "p")[2]).toEqual(["Empty"]);
    expect(bare).not.toContain("<ul");
    expect(html).not.toContain("Empty");
  });

  it("offers to take each lot, naming it, and to close the door", () => {
    expect(texts(html, "button")).toEqual([["Take"], ["Take"], ["Close door"]]);
    expect(html).toContain('aria-label="Take Mushrooms, 500 g, from Top shelf"');
    expect(html).toContain('aria-label="Take Mushrooms, 300 g, from Lower shelf"');
    expect(html.match(/<button type="button"/g)).toHaveLength(3);
  });

  it("says nothing of the hand, and has no Put back, with empty hands", () => {
    expect(html).toMatch(/<p[^>]*role="status"><\/p>/);
    expect(html).not.toContain("Put back");
    expect(html).not.toContain("Carrying");
  });

  describe("while carrying", () => {
    const carrying = render(starterFridge, {
      lotId: "mushroom-01",
      label: "Mushrooms",
      grams: 200,
    });

    it("says what is in hand, to screen readers too", () => {
      expect(carrying).toMatch(
        /<p[^>]*role="status">Carrying Mushrooms · 200 g<\/p>/,
      );
    });

    it("offers to put it back on each shelf", () => {
      expect(texts(carrying, "button")).toEqual([
        ["Take"],
        ["Put back here"],
        ["Put back here"],
        ["Close door"],
      ]);
      expect(carrying).toContain('aria-label="Put back here, Lower shelf"');
    });

    it("says why another lot cannot be taken, with no button for it", () => {
      expect(texts(carrying, "li")).toEqual([
        ["Mushrooms", "500 g", "Take"],
        ["Mushrooms", "300 g", "You are holding another lot. Put it back first."],
      ]);
    });

    it("offers to put it back on a bare shelf", () => {
      const bare = render(
        { ...starterFridge, shelves: [{ label: "Door shelf", lots: [] }] },
        { lotId: "tofu-01", label: "Tofu", grams: 200 },
      );
      expect(texts(bare, "p")[2]).toEqual(["Empty"]);
      expect(texts(bare, "button")).toEqual([["Put back here"], ["Close door"]]);
    });
  });
});

describe("the amount to take", () => {
  it.each([
    [500, 200],
    [200, 200],
    [130, 130],
    [30, 30],
  ])("from %i g starts at %i g", (left, grams) => {
    expect(startingGrams(left)).toBe(grams);
  });

  it.each<[number, -1 | 1, number, number]>([
    [200, 1, 500, 250],
    [200, -1, 500, 150],
    [500, 1, 500, 500],
    [50, -1, 500, 50],
    [300, 1, 330, 330],
    [80, -1, 330, 50],
    [30, -1, 30, 30],
    [30, 1, 30, 30],
  ])("from %i g, a press of %i with %i g left gives %i g", (grams, by, left, next) => {
    expect(steppedGrams(grams, by, left)).toBe(next);
  });
});
