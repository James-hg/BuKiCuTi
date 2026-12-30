/** What is said when the game will not do something, or E has nothing to do. */

import { BURNERS, OVERDONE_AFTER } from "../game/content/service";
import type { Refusal } from "../game/core/commands";
import type { GameSnapshot, StoveView } from "../game/core/snapshot";
import { trayCondition } from "../game/kitchen/tray";
import type { ObjectId } from "../game/types";

/** A warning is given from this many game minutes before a ready pot spoils. */
export const SPOIL_WARNING = 10;

/** How long a pot on the stove still has before it is spoiled. */
export const spoilsIn = ({ readyAt }: StoveView["pots"][number], now: number): number =>
  readyAt + OVERDONE_AFTER - now;

/** Every way the game says no, in words. */
export const REFUSALS: Readonly<Record<Refusal, string>> = {
  notNow: "Not just now.",
  busy: "Finish what you are doing first.",
  noWayThere: "There is no way there.",
  nothingHere: "Nothing to do here.",
  notFound: "That is not there any more.",
  badAmount: "That amount will not do.",
  handsFull: "Your hands are full.",
  handsEmpty: "Your hands are empty.",
  noRoom: "There is no room.",
  emptyOrder: "There is nothing in the order.",
  tooExpensive: "That costs more than you have.",
  nothingComing: "Nothing is on its way.",
  badSteps: "Those steps will not do.",
  missingFood: "Some food is missing.",
  noBroth: "There is no broth.",
  stoveFull: "Both burners are taken.",
  noCleanDishes: "No clean bowls left. Wash up at the sink.",
  notReady: "The pot is not ready yet.",
  spoiled: "That is spoiled. It belongs in the bin.",
  wrongPot: "That is not what they ordered.",
};

/** The words for a refusal. With the wrong pot, what the guest asked for is said again. */
export function refusalWords(reason: Refusal, game: GameSnapshot | null): string {
  const asked = reason === "wrongPot" && game?.guests.find(({ place }) => place === null)?.words;
  return asked ? `${REFUSALS[reason]} They asked: \u201c${asked}\u201d` : REFUSALS[reason];
}

/** Why E opens the stove's sheet and does not heat the tray in hand, or null. */
export function stoveNote({ trays, stove, dishes }: GameSnapshot): string | null {
  if (!trays.length) return null;
  if (!stove.servings) {
    return stove.brothReadyAt === null
      ? "There is no broth, so nothing can be heated."
      : "The broth is not ready, so nothing can be heated yet.";
  }
  if (stove.pots.length >= BURNERS) return REFUSALS.stoveFull;
  return dishes.clean ? null : REFUSALS.noCleanDishes;
}

/**
 * What to say of E at a spot that offers nothing just now, or null where there
 * is nothing to say.
 */
export function idleWords(game: GameSnapshot, site: ObjectId | null): string | null {
  const { hands, trays, dish, tea, tableDirty, guests, dishes } = game;
  if (site === "guests") return "Nobody is waiting to be asked.";
  if (site === "sink") {
    return dishes.dirty ? "Put down what you carry to wash up." : "There is nothing to wash up.";
  }
  if (site !== "table") return null;
  if (dish && (dish.overdone || trayCondition(dish.tray) === "Spoiled")) return REFUSALS.spoiled;
  if (tableDirty) {
    return hands || trays.length || dish || tea.cups ? "Put down what you carry to clear the table." : null;
  }
  const guest = guests.find(({ place }) => place === null);
  if (!guest) return "Nobody is at the table.";
  if (guest.state === "sittingDown") return "They are still sitting down.";
  if (guest.state === "eating") return "They are still eating.";
  return trays.length ? "Heat the pot on the stove first." : "They are waiting for their pot.";
}
