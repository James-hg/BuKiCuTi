/** For tests of the journal: games brought through their days by commands. */
import type { Game } from "../../game/core/game";
import { gameInShop, openAt } from "../../game/core/game.fake";
import { guestState } from "../../game/service/guests";
import { must, until } from "../ShopNews.fake";

/** Sleeps to the next 7 AM, from wherever the day stands. */
export function night(game: Game): void {
  openAt(game, "sign");
  must(game, { type: "sleep" });
}

/**
 * Holds one lunch and looks after the first `count` guests to the end, without
 * walking or cooking. The rest are never asked.
 */
export function lunch(game: Game, count = Infinity): void {
  // Broth out of nowhere: cooking it is tested elsewhere.
  game.kitchen.stove.load({ ...game.kitchen.stove.save(), servings: 8 });
  until(game, () => game.day.mayOpen(game.clock.minuteOfDay));
  openAt(game, "sign");
  must(game, { type: "openShop", hours: 4 });
  must(game, { type: "closePanel" });
  const fed = new Set<string>();
  until(game, () => {
    const { guests, clock, cashbook } = game;
    const { now } = clock;
    const asked = guests.toAsk(now);
    if (asked && (fed.size < count || fed.has(asked.id))) {
      fed.add(asked.id);
      guests.takeOrder(asked, asked.wants, now);
    }
    const seated = guests.atTable(now);
    const state = seated && guestState(seated, now);
    if (state === "seated") guests.serve(seated!, now);
    if (state === "done") {
      cashbook.record({ id: `sale-${seated!.id}`, at: now, reason: "sale", cents: 700 });
      guests.leave(seated!, "paid", now);
      guests.clearTable(now);
    }
    return !game.day.inService;
  });
}

export function joined(shopName = "Two Pots"): Game {
  const game = gameInShop();
  must(game, { type: "beginStory", shopName });
  return game;
}

/** The evening of the first lunch: its page waits. */
export function firstEvening(): Game {
  const game = joined();
  lunch(game);
  return game;
}

/** The evening the line became a matter to decide, on day 2. `fed` of the guests were looked after. */
export function lineFormed(fed = 1): Game {
  const game = firstEvening();
  must(game, { type: "readPage", page: "founding" });
  night(game);
  lunch(game, fed);
  if (game.story.lineSince === null) {
    night(game);
    lunch(game, fed);
  }
  return game;
}

/** Two lunches after the line, so that its page waits. */
export function judged(fed = Infinity): Game {
  const game = lineFormed();
  openAt(game, "sign");
  must(game, { type: "chooseWelcome", welcome: "smallMenu" });
  must(game, { type: "closePanel" });
  for (let i = 0; i < 2; i++) {
    night(game);
    lunch(game, fed);
  }
  return game;
}
