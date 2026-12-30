import { describe, expect, it } from "vitest";
import type { Game } from "../game/core/game";
import { openAt } from "../game/core/game.fake";
import { BookPanel } from "./BookPanel";
import { ignoreHeldEnter } from "./keys";
import { lessonWords, StockCall, StockPage } from "./StockLesson";
import { draw, finishWork, gameAt, held, words } from "./StovePanel.fake";
import { renderToStaticMarkup } from "react-dom/server";

const STUDY = "Study, 15 min";
const CALL = "Call Riverside Produce, 15 min";

const nextMorning = (game: Game) => {
  openAt(game, "sign");
  game.dispatch({ type: "sleep" });
};

/** On the second morning, at this spot. */
function dayTwo(spot: "book" | "orders"): Game {
  const game = gameAt(spot);
  nextMorning(game);
  openAt(game, spot);
  return game;
}

const page = (game: Game) =>
  draw(() => StockPage({ game: game.snapshot(), dispatch: (command) => game.dispatch(command) }));
const call = (game: Game) =>
  renderToStaticMarkup(<StockCall game={game.snapshot()} dispatch={(command) => game.dispatch(command)} />);
const book = (game: Game) =>
  renderToStaticMarkup(<BookPanel game={game.snapshot()} dispatch={(command) => game.dispatch(command)} />);

describe("the lesson on reordering", () => {
  it("shows nothing on day 1", () => {
    const game = gameAt("book");
    expect(page(game).html).toBe("");
    expect(words(book(game))).not.toContain("How much to keep");
    openAt(game, "orders");
    expect(words(call(game))).toBe("");
  });

  it("is a second page of the cookbook from day 2", () => {
    const game = dayTwo("book");
    const { html, button } = page(game);
    expect(words(html)).toContain("How much to keep");
    expect(words(html)).not.toContain("A delivery takes");
    expect(button(STUDY).props.onKeyDown).toBe(ignoreHeldEnter);
    expect(book(game).indexOf("broth")).toBeLessThan(book(game).indexOf("How much to keep"));
  });

  it("is studied, and then what he wrote can be read", () => {
    const game = dayTwo("book");
    page(game).press(STUDY, 2);
    expect(game.work).toBeNull();
    page(game).press(STUDY);
    const busy = page(game);
    expect(held(busy.html, STUDY)).toBe(true);
    expect(words(busy.html)).toContain("Reading it until 7:1");
    expect(words(busy.html)).not.toContain("A delivery takes");
    finishWork(game);
    const { html } = page(game);
    expect(words(html)).toContain("A delivery takes 2 hours or 8. If you use 600 g a day");
    expect(html).not.toContain(STUDY);
    openAt(game, "orders");
    expect(words(call(game))).toBe("");
  });

  it("can be had from Riverside Produce, and is then in the book too", () => {
    const game = dayTwo("orders");
    expect(words(call(game))).toContain(CALL);
    game.dispatch({ type: "studyStock" });
    expect(words(call(game))).toContain("On the telephone until 7:1");
    finishWork(game);
    expect(words(call(game))).toContain("Riverside Produce said");
    expect(words(call(game))).not.toContain(CALL);
    openAt(game, "book");
    expect(words(page(game).html)).toContain("A delivery takes");
  });

  it("uses the player's own use of the food they use most", () => {
    const snapshot = dayTwo("book").snapshot();
    const foods = snapshot.stock.foods.map((food) =>
      food.foodId === "mushrooms" ? { ...food, usedPerDay: 400 } : food.foodId === "onions" ? { ...food, usedPerDay: 250 } : food,
    );
    expect(lessonWords({ ...snapshot, stock: { ...snapshot.stock, foods } })).toBe(
      "A delivery takes 2 hours or 8. If you use 400 g of mushrooms a day and order when the shelf is empty, tomorrow's lunch has none.",
    );
  });
});
