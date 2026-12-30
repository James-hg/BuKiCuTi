/** For tests of the shop's sheets, tickets and news: a day under way. */
import { brothSteps } from "../game/content/menu";
import type { PotId } from "../game/content/menu";
import type { Command } from "../game/core/commands";
import type { Game } from "../game/core/game";
import { gameInShop, openAt } from "../game/core/game.fake";
import { guestState, type GuestState } from "../game/service/guests";
import type { Tray } from "../game/kitchen/tray";

export function must(game: Game, command: Command): void {
  const reply = game.dispatch(command);
  if (!reply.ok) throw new Error(`${command.type}: ${reply.reason}`);
}

export const tray = (potId: PotId, n = 1): Tray => ({ id: `tray-${potId}-${n}`, potId, portions: [] });

/** A new game in the shop with broth on the stove, before opening. */
export function withBroth(): Game {
  const game = gameInShop();
  game.kitchen.recipe.practise(brothSteps);
  game.kitchen.stove.servings = 8;
  return game;
}

/** The practice day, just opened: guests come after 3, 35 and 70 minutes. */
export function opened(): Game {
  const game = withBroth();
  openAt(game, "sign");
  must(game, { type: "openShop", hours: 2 });
  must(game, { type: "closePanel" });
  return game;
}

/** A game of chapter 2 in which tea has been chosen for those who wait. */
export function chooseTea(game: Game): Game {
  game.story.load({
    joined: true, shopName: "Two Pots", chapter: 2, lineSince: 1, welcome: "tea",
    shifts: [], pages: ["founding"], read: [], secondSince: 1, openedAt: null, shutAt: null,
  });
  game.day.practice = false;
  return game;
}

/** A full lunch with tea chosen, just opened: the first guest comes after 5 minutes. */
export function teaLunch(): Game {
  const game = chooseTea(withBroth());
  until(game, () => game.day.mayOpen(game.clock.minuteOfDay));
  openAt(game, "sign");
  must(game, { type: "openShop", hours: 4 });
  must(game, { type: "closePanel" });
  return game;
}

/** Makes a pot of tea at the island and waits for it, leaving the sheet shut. */
export function makePot(game: Game): void {
  openAt(game, "island");
  must(game, { type: "makeTea" });
  until(game, () => game.work === null);
  must(game, { type: "closePanel" });
}

/** Lets game minutes pass until `test` holds. */
export function until(game: Game, test: () => boolean): void {
  for (let i = 0; i < 500 && !test(); i++) game.tick(game.day.secondsPerMinute);
  if (!test()) throw new Error("It never came to pass.");
}

export const minutes = (game: Game, count: number): void => {
  for (let i = 0; i < count; i++) game.tick(game.day.secondsPerMinute);
};

/** Lets time pass until the guest at `index` of today's list is `state`. */
export const untilGuest = (game: Game, index: number, state: GuestState): void =>
  until(game, () => guestState(game.guests.list[index], game.clock.now) === state);

/** Writes down a pot for the guest at the door, leaving the sheet shut. */
export function takeOrder(game: Game, potId: PotId): void {
  openAt(game, "guests");
  must(game, { type: "takeOrder", guestId: game.guests.toAsk(game.clock.now)!.id, potId });
  must(game, { type: "closePanel" });
}

/** Walks to a spot without pressing anything there. */
export function walk(game: Game, id: "stove" | "table" | "sink" | "guests"): void {
  if (game.panel) must(game, { type: "closePanel" });
  must(game, { type: "approach", id });
  for (let i = 0; i < 2000 && game.shopkeeper.site?.id !== id; i++) game.tick(1 / 60);
}
