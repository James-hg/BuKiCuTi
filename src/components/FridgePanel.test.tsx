import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { addStarterStock } from "../game/content/starterStock";
import type { Command } from "../game/core/commands";
import type { Game } from "../game/core/game";
import { gameInShop, openAt } from "../game/core/game.fake";
import { mushrooms } from "../game/kitchen/lot.fake";
import { FridgePanel, moveFood, startingGrams, steppedGrams } from "./FridgePanel";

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

describe("moving food", () => {
  /** Asks for a move as the sheet does, against the snapshot on screen. */
  const move = (game: Game, command: Parameters<typeof moveFood>[2]) =>
    moveFood(game.snapshot(), (asked) => game.dispatch(asked), command);

  /** True if a button in `html` carries this focus name. */
  const hasButton = (html: string, focus: string) =>
    html.includes(`data-focus="${focus.replaceAll('"', "&quot;")}"`);

  it("after a take, goes to that shelf's Put back here", () => {
    const game = open();
    const next = move(game, takeTop(200))!;
    expect(next).toEqual({ focus: "put top", said: "" });
    expect(game.snapshot().hands?.grams).toBe(200);
    expect(hasButton(render(game), next.focus)).toBe(true);
  });

  it("after a put, goes to the lot's Take button there and says what moved", () => {
    const game = open();
    move(game, takeTop(200));
    const next = move(game, { type: "put", to: "lower" })!;
    expect(next.said).toBe("Put 200 g of Mushrooms on Lower shelf");
    expect(game.snapshot().hands).toBeNull();
    expect(hasButton(render(game), next.focus)).toBe(true);
    expect(next.focus).toContain("lower");
  });

  it.each([
    ["too much taken", takeTop(501)],
    ["a lot that is not there", { ...takeTop(50), lotId: "tofu-01" }],
    ["a put with empty hands", { type: "put", to: "top" } as const],
  ])("plans nothing and changes nothing after %s", (_, command) => {
    const game = open();
    const [before, html] = [game.snapshot(), render(game)];
    expect(move(game, command)).toBeNull();
    expect(game.snapshot()).toEqual(before);
    expect(render(game)).toBe(html);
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
