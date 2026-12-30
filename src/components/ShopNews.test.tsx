import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { OVERDONE_AFTER } from "../game/content/service";
import type { Game } from "../game/core/game";
import { openAt } from "../game/core/game.fake";
import type { GameSnapshot } from "../game/core/snapshot";
import { ShopNews, shopNews } from "./ShopNews";
import { idleWords, refusalWords, REFUSALS, stoveNote } from "./ShopNews.words";
import { minutes, must, opened, takeOrder, teaLunch, tray, until, untilGuest, walk, withBroth } from "./ShopNews.fake";

/** The news of what `change` does, seen as the screen sees it. */
function newsOf(game: Game, change: () => void): string | null {
  const before = game.snapshot();
  change();
  return shopNews(before, game.snapshot());
}

/** The news of each minute, one at a time, with the minute it came. */
function heard(game: Game, count: number): [number, string][] {
  const all: [number, string][] = [];
  for (let i = 1; i <= count; i++) {
    const said = newsOf(game, () => minutes(game, 1));
    if (said) all.push([i, said]);
  }
  return all;
}

/** A Garden ticket at the table, and its pot on the fire. */
function heating(): Game {
  const game = opened();
  untilGuest(game, 0, "atDoor");
  takeOrder(game, "garden");
  game.shopkeeper.trays = [tray("garden")];
  walk(game, "stove");
  must(game, { type: "interact" });
  return game;
}

describe("shopNews", () => {
  it("says a guest came, and nothing of minutes that change nothing", () => {
    expect(heard(opened(), 5)).toEqual([[3, "A guest is at the door."]]);
  });

  it("says why a guest was lost", () => {
    const unasked = opened();
    untilGuest(unasked, 0, "atDoor");
    expect(heard(unasked, 30)).toEqual([[30, "A guest left before you took their order."]]);

    const unfed = opened();
    untilGuest(unfed, 0, "atDoor");
    takeOrder(unfed, "garden");
    expect(heard(unfed, 45)).toContainEqual([45, "A guest gave up waiting for their food."]);
  });

  it("says when the line was full", () => {
    const game = opened();
    untilGuest(game, 0, "atDoor");
    const [first] = game.guests.list;
    // Three at once: the last finds no room.
    const soon = game.clock.now + 1;
    game.guests.list = [0, 1, 2].map((i) => ({ ...first, id: `guest-${i}`, arrivesAt: soon }));
    expect(newsOf(game, () => minutes(game, 1))).toBe("A guest left, as the line at the door was full.");
  });

  it("says nothing of a guest the player turned away", () => {
    const game = opened();
    untilGuest(game, 0, "atDoor");
    openAt(game, "guests");
    const guestId = game.guests.toAsk(game.clock.now)!.id;
    expect(newsOf(game, () => must(game, { type: "turnAway", guestId }))).toBeNull();
  });

  it("follows a pot: ready, about to spoil, spoiled, and lifted too late", () => {
    const game = heating();
    const pot = heard(game, 30).filter(([, said]) => said.includes("Garden"));
    expect(pot).toEqual([
      [10, "The Garden pot is ready."],
      [10 + OVERDONE_AFTER - 10, "The Garden pot is about to spoil."],
      [10 + OVERDONE_AFTER, "The Garden pot is spoiled on the stove."],
    ]);
    expect(newsOf(game, () => must(game, { type: "interact" }))).toBe(
      "That pot was left too long. It is spoiled: put it in the bin.",
    );
  });

  it("follows a meal: finished, then paid for", () => {
    const game = heating();
    minutes(game, 10);
    must(game, { type: "interact" });
    walk(game, "table");
    must(game, { type: "interact" });
    const meal = heard(game, 15);
    expect(meal).toContainEqual([15, "A guest has finished and wants to pay."]);
    expect(newsOf(game, () => must(game, { type: "interact" }))).toBe("Paid: +¥7.00.");
    // Clearing is the player's own doing.
    expect(newsOf(game, () => must(game, { type: "interact" }))).toBeNull();
  });

  it("says the door is closed, at closing time or when closed early", () => {
    const late = opened();
    const closing = heard(late, 120).at(-1)!;
    expect(closing).toEqual([120, "The door is closed."]);

    const early = opened();
    openAt(early, "sign");
    expect(newsOf(early, () => must(early, { type: "closeShop" }))).toBe("The door is closed.");
  });

  it("says when the last clean bowls go", () => {
    const game = heating();
    game.kitchen.dishes.clean = 1;
    game.shopkeeper.trays = [tray("garden", 2)];
    expect(newsOf(game, () => must(game, { type: "interact" }))).toBe(REFUSALS.noCleanDishes);
  });

  it("says the one that costs money, of two things at once", () => {
    const game = opened();
    untilGuest(game, 0, "atDoor");
    takeOrder(game, "garden");
    const [first, second] = game.guests.list;
    const next = game.clock.now + 1;
    game.guests.list = [
      { ...first, orderedAt: next - 45 },
      { ...second, arrivesAt: next },
    ];
    expect(newsOf(game, () => minutes(game, 1))).toBe("A guest gave up waiting for their food.");
  });

  it("says nothing of the night", () => {
    const game = opened();
    openAt(game, "sign");
    must(game, { type: "closeShop" });
    expect(newsOf(game, () => must(game, { type: "sleep" }))).toBeNull();
  });
});

describe("ShopNews", () => {
  it("is a live region, there before it has anything to say", () => {
    expect(renderToStaticMarkup(<ShopNews news={{ said: null, count: 0 }} />)).toMatch(
      /^<div role="status"[^>]*><\/div>$/,
    );
    expect(renderToStaticMarkup(<ShopNews news={{ said: "Hello.", count: 1 }} />)).toContain(">Hello.</p>");
  });
});

describe("words for no", () => {
  it("has some for every refusal", () => {
    for (const words of Object.values(REFUSALS)) expect(words).toMatch(/^[A-Z].+\.$/);
  });

  it("says the wrong pot, and what the guest asked for", () => {
    const game = heating();
    minutes(game, 10);
    must(game, { type: "interact" });
    game.shopkeeper.dish = { tray: tray("house"), overdone: false };
    walk(game, "table");
    const reply = game.dispatch({ type: "interact" });
    expect(reply).toEqual({ ok: false, reason: "wrongPot" });
    expect(refusalWords("wrongPot", game.snapshot())).toBe(
      "That is not what they ordered. They asked: \u201cJust greens in my pot today, please.\u201d",
    );
    expect(refusalWords("spoiled", game.snapshot())).toBe(REFUSALS.spoiled);
  });

  it("says why the stove did not take the tray", () => {
    const note = (change: (game: Game) => void) => {
      const game = withBroth();
      game.shopkeeper.trays = [tray("garden")];
      change(game);
      return stoveNote(game.snapshot());
    };
    expect(note(() => {})).toBeNull();
    expect(note((game) => (game.shopkeeper.trays = []))).toBeNull();
    expect(note((game) => (game.kitchen.stove.servings = 0))).toBe("There is no broth, so nothing can be heated.");
    expect(note((game) => game.kitchen.stove.pourAway())).toContain("There is no broth");
    expect(
      note((game) => {
        game.kitchen.stove.pourAway();
        game.kitchen.stove.simmer(game.clock.now);
      }),
    ).toBe("The broth is not ready, so nothing can be heated yet.");
    expect(
      note((game) => {
        game.kitchen.stove.heat(tray("garden", 2), 0);
        game.kitchen.stove.heat(tray("garden", 3), 0);
      }),
    ).toBe(REFUSALS.stoveFull);
    expect(note((game) => (game.kitchen.dishes.clean = 0))).toBe(REFUSALS.noCleanDishes);
  });

  it("says why E has nothing to do at a spot", () => {
    const base = withBroth().snapshot();
    const guest = (state: GameSnapshot["guests"][number]["state"]) => ({
      id: "guest-1-1", look: 0, state, place: null, words: "", ticket: "garden" as const, patienceEnds: null,
    });
    const at = (site: Parameters<typeof idleWords>[1], fields: Partial<GameSnapshot> = {}) =>
      idleWords({ ...base, ...fields }, site);
    const spoiled = { tray: tray("garden"), overdone: true };
    expect(at("table", { dish: spoiled })).toBe(REFUSALS.spoiled);
    expect(at("table")).toBe("Nobody is at the table.");
    expect(at("table", { guests: [guest("sittingDown")] })).toBe("They are still sitting down.");
    expect(at("table", { guests: [guest("eating")] })).toBe("They are still eating.");
    expect(at("table", { guests: [guest("seated")] })).toBe("They are waiting for their pot.");
    expect(at("table", { guests: [guest("seated")], trays: [tray("garden")] })).toBe(
      "Heat the pot on the stove first.",
    );
    expect(at("table", { tableDirty: true, trays: [tray("garden")] })).toBe(
      "Put down what you carry to clear the table.",
    );
    expect(at("sink")).toBe("There is nothing to wash up.");
    expect(at("sink", { dishes: { clean: 6, dirty: 2 } })).toBe("Put down what you carry to wash up.");
    expect(at("guests")).toBe("Nobody is waiting to be asked.");
    expect([at(null), at("fridge")]).toEqual([null, null]);
  });
});

describe("tea", () => {
  it("is news when it is poured", () => {
    for (const [count, said] of [[1, "Poured 1 cup of tea."], [2, "Poured 2 cups of tea."]] as const) {
      const game = teaLunch();
      until(game, () => game.guests.line(game.clock.now).length === 2);
      expect(newsOf(game, () => game.guests.pourTea(count, game.clock.now))).toBe(said);
      expect(newsOf(game, () => minutes(game, 1))).toBeNull();
    }
  });

  it("is in the way of clearing the table", () => {
    const game = withBroth();
    game.guests.tableDirty = true;
    game.shopkeeper.tea = 2;
    expect(idleWords(game.snapshot(), "table")).toBe("Put down what you carry to clear the table.");
  });
});
