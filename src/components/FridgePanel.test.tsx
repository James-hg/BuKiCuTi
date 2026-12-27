import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { addStarterStock } from "../game/content/starterStock";
import type { Command } from "../game/core/commands";
import type { Game } from "../game/core/game";
import { gameInShop, openAt } from "../game/core/game.fake";
import { mushrooms } from "../game/kitchen/lot.fake";
import { FridgePanel } from "./FridgePanel";

// Opening, closing, focus and the amount row need a real dialog: those are
// checked in a browser.

/** A game with the fridge open on the starter stock, or with bare shelves. */
function open({ stocked = true } = {}): Game {
  const game = gameInShop();
  if (stocked) addStarterStock(game.kitchen);
  openAt(game, "fridge");
  return game;
}

const render = (game: Game) =>
  renderToStaticMarkup(
    <FridgePanel game={game.snapshot()} dispatch={(command) => game.dispatch(command)} />,
  );

/** The text of each element of one tag, in order. */
const texts = (html: string, tag: string) =>
  [...html.matchAll(new RegExp(`<${tag}[^>]*>(.*?)</${tag}>`, "g"))].map(
    ([, inner]) => inner.replace(/<[^>]+>/g, "|").split("|").filter(Boolean),
  );

const takeTop = (grams: number): Extract<Command, { type: "take" }> => ({
  type: "take",
  from: "top",
  lotId: "mushroom-01",
  grams,
});

describe("FridgePanel", () => {
  const html = render(open());

  it("is a sheet named for the fridge", () => {
    const labelledBy = html.match(/<dialog[^>]*aria-labelledby="([^"]+)"/)![1];
    expect(html).toMatch(new RegExp(`<h2 id="${labelledBy}"[^>]*>Fridge 01</h2>`));
  });

  it("shows both temperatures and the open door", () => {
    expect(texts(html, "p")[0]).toEqual(["Actual 3°C", "Target 3°C", "Door open"]);
  });

  it("follows the temperature as it rises", () => {
    const game = open();
    for (let i = 0; i < 5; i++) game.tick(0.5);
    expect(texts(render(game), "p")[0][0]).toBe("Actual 3.5°C");
  });

  it("lists each shelf's lots with their weight", () => {
    expect(texts(html, "h3").flat()).toEqual(["Top shelf", "Lower shelf"]);
    expect(texts(html, "li")).toEqual([
      ["Mushrooms", "500 g", "Take"],
      ["Mushrooms", "300 g", "Take"],
    ]);
  });

  it("keeps two lots of the same food as two rows", () => {
    const game = open();
    game.kitchen.fridge.shelves[0].add(mushrooms(1250, 0, { id: "lot-2" }));
    expect(texts(render(game), "li")).toEqual([
      ["Mushrooms", "500 g", "Take"],
      ["Mushrooms", "1.25 kg", "Take"],
      ["Mushrooms", "300 g", "Take"],
    ]);
  });

  it("says Empty for a shelf with nothing on it, with no list", () => {
    const bare = render(open({ stocked: false }));
    expect(texts(bare, "p").slice(2)).toEqual([["Empty"], ["Empty"]]);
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
    const game = open();
    game.dispatch(takeTop(200));
    const carrying = render(game);

    it("says what is in hand, to screen readers too", () => {
      expect(carrying).toMatch(/<p[^>]*role="status">Carrying Mushrooms · 200 g<\/p>/);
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
        ["Mushrooms", "300 g", "Take"],
        ["Mushrooms", "300 g", "You are holding another lot. Put it back first."],
      ]);
    });

    it("offers to put it back on a bare shelf", () => {
      const bare = open({ stocked: false });
      bare.shopkeeper.hands = mushrooms(200);
      const html = render(bare);
      expect(texts(html, "p").slice(2)).toEqual([["Empty"], ["Empty"]]);
      expect(texts(html, "button")).toEqual([
        ["Put back here"],
        ["Put back here"],
        ["Close door"],
      ]);
    });
  });
});
