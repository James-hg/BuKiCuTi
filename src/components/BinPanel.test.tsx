import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Game } from "../game/core/game";
import { gameInShop, openAt } from "../game/core/game.fake";
import type { Portion } from "../game/kitchen/food";
import { mushrooms } from "../game/kitchen/lot.fake";
import { BinPanel, throwAway } from "./BinPanel";
import { tray } from "./TrayList.fake";

// Clicks, focus and the announcement after a throw need a real page: those are
// checked in a browser.

/** A game with the bin open and this in hand. */
function open(hands: Portion | null = null): Game {
  const game = gameInShop();
  openAt(game, "bin");
  game.shopkeeper.hands = hands;
  return game;
}

const render = (game: Game) =>
  renderToStaticMarkup(
    <BinPanel game={game.snapshot()} dispatch={(command) => game.dispatch(command)} />,
  );

/** The text of each button, its parts apart. */
const buttons = (html: string) =>
  [...html.matchAll(/<button[^>]*>(.*?)<\/button>/g)].map(([, inner]) =>
    inner.replace(/<[^>]+>/g, "|").split("|").filter(Boolean),
  );

const toss = (game: Game) =>
  throwAway(game.snapshot(), (command) => game.dispatch(command));

describe("BinPanel", () => {
  it("is a sheet called Bin", () => {
    expect(render(open())).toMatch(/<h2[^>]*>Bin<\/h2>/);
  });

  it("with empty hands, says what the bin is for, with nothing to press but Close", () => {
    const html = render(open());
    expect(html).toContain("Your hands are empty. Bring here what you want to throw away.");
    expect(buttons(html)).toEqual([["Close"]]);
    expect(html).toContain("Thrown away so far: 0 g");
  });

  it("with food in hand, has one button to throw it away, then the total", () => {
    const html = render(open(mushrooms(200, 2000)));
    expect(buttons(html)).toEqual([["Throw away 200 g"], ["Close"]]);
    expect(html).toContain('aria-label="Throw away 200 g of Mushrooms"');
    expect(html).toMatch(/role="status">Carrying Mushrooms · 200 g · Fair</);
    expect(html.indexOf("Thrown away so far")).toBeGreaterThan(html.indexOf("Throw away 200 g"));
    expect(html).not.toContain("still fresh");
    expect(html).not.toContain("Your hands are empty");
  });

  it("also says on the button that fresh food is still fresh", () => {
    const html = render(open(mushrooms(200)));
    expect(buttons(html)).toEqual([["Throw away 200 g", "It is still fresh"], ["Close"]]);
    expect(html).toContain('aria-label="Throw away 200 g of Mushrooms. It is still fresh"');
  });

  it("says Spoiled of spoiled food", () => {
    expect(render(open(mushrooms(200, 4000)))).toContain("Carrying Mushrooms · 200 g · Spoiled");
  });

  it("throws away what is in hand, fresh or not, and adds it to the total", () => {
    const game = open(mushrooms(200));
    expect(toss(game)).toBe("Threw away 200 g of Mushrooms");
    expect(game.snapshot().hands).toBeNull();
    let html = render(game);
    expect(html).toContain("Thrown away so far: 200 g");
    expect(buttons(html)).toEqual([["Close"]]);
    game.shopkeeper.hands = mushrooms(1000, 4000, { id: "lot-2" });
    toss(game);
    html = render(game);
    expect(html).toContain("Thrown away so far: 1.2 kg");
  });

  it("announces nothing and changes nothing when there is nothing to throw", () => {
    const game = open();
    const before = game.snapshot();
    expect(toss(game)).toBeNull();
    expect(game.snapshot()).toEqual(before);
  });
});

describe("trays and a hot pot in the bin", () => {
  const holding = (...trays: ReturnType<typeof tray>[]) => {
    const game = open();
    game.shopkeeper.trays = trays;
    return game;
  };
  const tossTray = (game: Game, trayId: string) =>
    throwAway(game.snapshot(), (command) => game.dispatch(command), trayId);

  it("has a button for each kind of tray", () => {
    const html = render(holding(tray("a", "garden"), tray("b", "garden"), tray("c", "house", 3000)));
    expect(buttons(html)).toEqual([
      ["Throw away a Garden pot tray", "It is still fresh"],
      ["Throw away a House pot tray"],
      ["Close"],
    ]);
  });

  it("throws one tray away at a press, and counts its weight", () => {
    const game = holding(tray("a", "garden"), tray("b", "garden"));
    expect(tossTray(game, "a")).toBe("Threw away a Garden pot tray, 250 g");
    expect(game.snapshot().trays.map(({ id }) => id)).toEqual(["b"]);
    expect(render(game)).toContain("Thrown away so far: 250 g");
  });

  it.each([
    [false, "Throw away the hot House pot", ["It can still be served"]],
    [true, "Throw away the overdone House pot", []],
  ])("throws away a hot pot, overdone %s", (overdone, text, waste) => {
    const game = open();
    game.kitchen.dishes.use();
    game.shopkeeper.dish = { tray: tray("a", "house"), overdone };
    expect(buttons(render(game))[0]).toEqual([text, ...waste]);
    expect(toss(game)).toBe("Threw away the House pot, 575 g");
    expect(game.snapshot().dish).toBeNull();
    expect(render(game)).toContain("Your hands are empty.");
  });

  it("changes nothing for a tray that is not in hand", () => {
    const game = holding(tray("a", "garden"));
    expect(tossTray(game, "gone")).toBeNull();
    expect(game.snapshot().trays).toHaveLength(1);
  });
});
