import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { addStarterStock } from "../game/content/starterStock";
import type { Command } from "../game/core/commands";
import type { Game } from "../game/core/game";
import { gameInShop, openAt } from "../game/core/game.fake";
import { FridgePanel } from "./FridgePanel";
import { moveFood, startingGrams, steppedGrams } from "./StorageList";

// The amount row, focus and clicks need a real page: those are checked in a
// browser.

/** A game with the fridge open on the starter stock. */
function open(): Game {
  const game = gameInShop();
  addStarterStock(game.kitchen);
  openAt(game, "fridge");
  return game;
}

const render = (game: Game) =>
  renderToStaticMarkup(
    <FridgePanel game={game.snapshot()} dispatch={(command) => game.dispatch(command)} />,
  );

const takeTop = (grams: number): Extract<Command, { type: "take" }> => ({
  type: "take",
  from: "top",
  lotId: "mushroom-01",
  grams,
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
