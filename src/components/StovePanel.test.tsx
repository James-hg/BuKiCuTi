import { describe, expect, it } from "vitest";
import { brothSteps, type BrothStep } from "../game/content/menu";
import type { Game } from "../game/core/game";
import { openAt } from "../game/core/game.fake";
import { BrothSteps, MIXED_STEPS } from "./BrothSteps";
import { ignoreHeldEnter } from "./keys";
import { BrothOnStove, StovePanel, StoveSheet } from "./StovePanel";
import { draw, finishWork, food, gameAt, held, learnedGame, words } from "./StovePanel.fake";

const COOK = "Cook a batch, 5 min";

/** The sheet as it stands, after `tried` as the last order sent from it. */
function stove(game: Game, tried: readonly BrothStep[] | null = null) {
  let sent: readonly BrothStep[] | null = null;
  const made = draw(() =>
    StoveSheet({
      game: game.snapshot(),
      dispatch: (command) => game.dispatch(command),
      tried,
      onTried: (steps) => {
        sent = steps;
      },
    }),
  );
  return {
    ...made,
    text: words(made.html),
    /** Sends an order from the steps, and gives what the sheet remembers of it. */
    try(steps: readonly BrothStep[]) {
      const list = made.find(({ type }) => type === BrothSteps)!;
      (list.props.onTry as (steps: readonly BrothStep[]) => void)(steps);
      return sent as readonly BrothStep[] | null;
    },
  };
}

/** The lower part of the sheet once the broth is learned, with its own handlers. */
const broth = (game: Game) =>
  draw(() =>
    BrothOnStove({ game: game.snapshot(), dispatch: (command) => game.dispatch(command) }),
  );

/** A game taught by the book, standing at the stove. */
function taughtGame(): Game {
  const game = gameAt("book");
  game.dispatch({ type: "study" });
  finishWork(game);
  openAt(game, "stove");
  return game;
}

/** Puts food for one batch on the island. */
function stockIsland(game: Game) {
  game.kitchen.island.add(food("onions", 500));
  game.kitchen.island.add(food("beefBones", 1000));
}

describe("the stove before the recipe is known", () => {
  it("says where to ask", () => {
    const { text, html } = stove(gameAt("stove"));
    expect(text).toContain("you don’t know how his broth begins");
    expect(text).toContain("Read his handbook on the counter, or call the market cook from the desk.");
    expect(html).not.toContain("Try this order");
  });

  it("opens as a sheet that closes the panel", () => {
    const game = gameAt("stove");
    const { html } = draw(() =>
      StovePanel({ game: game.snapshot(), dispatch: (command) => game.dispatch(command) }),
    );
    expect(html).toContain("Close");
  });
});

describe("a practice batch", () => {
  it("offers the four steps, and says the samples are free", () => {
    const { text } = stove(taughtGame());
    expect(text).toContain("Practice uses free samples");
    expect(text).toContain("Try this order, 10 min");
    expect(text).not.toContain("It burnt.");
  });

  it("shows how it went only once it is done, and names the step that came too early", () => {
    const game = taughtGame();
    const order: BrothStep[] = ["brownOnions", "addWater", "addBones", "simmer"];
    const tried = stove(game).try(order);
    expect(tried).toEqual(order);
    expect(game.work).toMatchObject({ what: "practise", until: game.clock.now + 10 });

    const cooking = stove(game, tried);
    expect(cooking.text).not.toContain("It burnt.");
    expect(cooking.text).toContain("On the fire until");
    expect(cooking.html).toContain("Wait until this batch is done.");

    finishWork(game);
    const done = stove(game, tried);
    expect(done.text).toContain("It burnt. \u201cPour in cold water\u201d came too early.");
    expect(done.text).toContain("Try this order, 10 min");
    // After the sheet was closed, what was tried is no longer known.
    expect(stove(game).text).toContain("It burnt. A step came too early.");
  });

  it("remembers nothing of an order the game refused", () => {
    const game = taughtGame();
    stove(game).try(MIXED_STEPS);
    expect(stove(game).try(brothSteps)).toBeNull();
  });

  it("costs 10 minutes and nothing else, every time", () => {
    const game = taughtGame();
    const before = game.snapshot();
    for (const order of [MIXED_STEPS, brothSteps]) {
      const from = game.clock.now;
      stove(game).try(order);
      finishWork(game);
      expect(game.clock.now - from).toBe(10);
    }
    const after = game.snapshot();
    expect(after.cashCents).toBe(before.cashCents);
    expect(after.report).toEqual(before.report);
    expect(after.recipe.learned).toBe(true);
  });
});

describe("a real batch", () => {
  it("needs food on the island, not only in the fridge", () => {
    const game = learnedGame();
    game.kitchen.fridge.shelves[0].add(food("onions", 500));
    game.kitchen.fridge.shelves[0].add(food("beefBones", 1000));
    const made = broth(game);
    expect(words(made.html)).toContain("The broth is yours. None is on the stove.");
    expect(words(made.html)).toContain("On the island: 0 g of 500 g onions");
    expect(words(made.html)).toContain("On the island: 0 g of 1 kg beef bones");
    expect(words(made.html)).toContain("Bring what is short to the island first.");
    expect(held(made.html, COOK)).toBe(true);
    made.press(COOK);
    expect(game.work).toBeNull();
  });

  it("does not count spoiled bones", () => {
    const game = learnedGame();
    game.kitchen.island.add(food("onions", 300));
    game.kitchen.island.add(food("beefBones", 1000, 5000));
    const { html } = broth(game);
    expect(words(html)).toContain("On the island: 300 g of 500 g onions");
    expect(words(html)).toContain("On the island: 0 g of 1 kg beef bones");
    expect(held(html, COOK)).toBe(true);
  });

  it("is cooked once, on a double click or a held Enter", () => {
    const game = learnedGame();
    stockIsland(game);
    stockIsland(game);
    broth(game).press(COOK, 2);
    expect(game.work).toBeNull();
    const made = broth(game);
    expect(held(made.html, COOK)).toBe(false);
    expect(made.button(COOK).props.onKeyDown).toBe(ignoreHeldEnter);
    made.press(COOK);
    expect(game.work).toMatchObject({ what: "cookBroth", until: game.clock.now + 5 });
    made.press(COOK);
    expect(game.kitchen.island.grams).toBe(1500);
  });

  it("says when the simmering batch is ready", () => {
    const game = learnedGame();
    stockIsland(game);
    broth(game).press(COOK);
    const { html } = broth(game);
    expect(words(html)).toMatch(/Simmering\. Ready at \d+:\d\d AM\./);
    expect(words(html)).toContain("0 servings left of the last batch.");
    expect(html).not.toContain(COOK);
  });

  it("shows the servings, the pots on the fire, and another batch while there is room", () => {
    const game = learnedGame();
    stockIsland(game);
    broth(game).press(COOK);
    finishWork(game);
    while (game.kitchen.stove.brothReadyAt !== null) game.tick(0.5);
    game.kitchen.stove.heat({ id: "tray-1", potId: "garden", portions: [] }, game.clock.now);
    const made = broth(game);
    const text = words(made.html);
    expect(text).toContain("Broth ready: 7 servings left.");
    expect(text).toMatch(/On the fire Garden pot: ready at \d+:\d\d/);
    expect(made.html).toContain(COOK);

    game.kitchen.stove.servings = 9;
    const full = broth(game).html;
    expect(full).not.toContain(COOK);
    expect(words(full)).toContain("Another batch fits once 8 servings or fewer are left.");
  });

  it("says when a pot is ready to lift, or has been left too long", () => {
    const game = learnedGame();
    game.kitchen.stove.servings = 8;
    const tray = { potId: "house" as const, portions: [] };
    game.kitchen.stove.heat({ ...tray, id: "tray-1" }, game.clock.now - 40);
    game.kitchen.stove.heat({ ...tray, id: "tray-2" }, game.clock.now - 10);
    const text = words(broth(game).html);
    expect(text).toContain("House pot: left on too long");
    expect(text).toContain("House pot: ready to lift");
  });
});
