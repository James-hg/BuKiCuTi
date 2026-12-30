import { describe, expect, it, vi } from "vitest";
import type { Game } from "../game/core/game";
import { openAt } from "../game/core/game.fake";
import { GuestSheet, traysReady } from "./GuestPanel";
import type { Dispatch } from "./panels";
import { opened, tray, untilGuest } from "./ShopNews.fake";
import { draw, words } from "./StovePanel.fake";

/** The first guest at the door, and the sheet open on them. */
function asking(): Game {
  const game = opened();
  untilGuest(game, 0, "atDoor");
  openAt(game, "guests");
  return game;
}

const sheet = (game: Game, guestId = "guest-1-1", dispatch: Dispatch = game.dispatch.bind(game)) => {
  const spy = vi.fn(dispatch);
  return { ...draw(() => GuestSheet({ game: game.snapshot(), dispatch: spy, guestId })), spy };
};

const GARDEN = "Write down Garden pot, ¥7.00, 0 trays ready";

describe("the sheet about a guest", () => {
  it("says who has a cup of tea", () => {
    const game = asking();
    expect(sheet(game).html).not.toContain("cup of tea");
    game.guests.pourTea(1, game.clock.now);
    expect(words(sheet(game).html)).toContain("They have a cup of tea.");
  });

  it("gives their words, and the three pots with prices and trays ready", () => {
    const game = asking();
    game.shopkeeper.trays = [tray("garden")];
    game.kitchen.island.addTray(tray("garden", 2));
    game.kitchen.fridge.shelves[0].addTray(tray("mushroom"));
    const { html } = sheet(game);
    expect(words(html)).toContain("\u201cJust greens in my pot today, please.\u201d");
    for (const name of [
      "Write down Garden pot, ¥7.00, 2 trays ready",
      "Write down Mushroom pot, ¥10.00, 1 tray ready",
      "Write down House pot, ¥16.00, 0 trays ready",
    ]) {
      expect(html).toContain(`aria-label="${name}"`);
    }
    expect(html).toContain(">Turn away</button>");
  });

  it("does not count a spoiled tray", () => {
    const game = asking();
    const lot = { id: "l", foodId: "napaCabbage" as const, supplierId: "harbour", orderId: "o", grams: 250, costCents: 1, arrivedAt: 0 };
    game.kitchen.island.addTray({ ...tray("garden"), portions: [{ lot, grams: 250, wear: 1e9 }] });
    expect(traysReady(game.snapshot(), "garden")).toBe(0);
  });

  it("writes the pot down and closes, though no tray is ready", () => {
    const game = asking();
    const { press, spy } = sheet(game);
    press(GARDEN);
    expect(spy.mock.calls).toEqual([
      [{ type: "takeOrder", guestId: "guest-1-1", potId: "garden" }],
      [{ type: "closePanel" }],
    ]);
    expect([game.panel, game.guests.list[0].ticket]).toEqual([null, "garden"]);
  });

  it("turns away and closes", () => {
    const game = asking();
    const { press } = sheet(game);
    press("Turn away");
    expect([game.panel, game.guests.list[0].left]).toEqual([null, "turnedAway"]);
  });

  it("stays open if the game says no, and takes the second click of a double click for nothing", () => {
    const game = asking();
    const refused = sheet(game, "guest-1-1", () => ({ ok: false, reason: "notFound" }));
    refused.press(GARDEN);
    expect(refused.spy).toHaveBeenCalledTimes(1);
    const twice = sheet(game);
    twice.press(GARDEN, 2);
    twice.press("Turn away", 2);
    expect(twice.spy).not.toHaveBeenCalled();
  });

  it("says they left, and does not switch to the next in line", () => {
    const game = asking();
    untilGuest(game, 1, "atDoor");
    const { html } = sheet(game);
    expect(words(html)).toContain("They gave up waiting and left.");
    expect(html).not.toContain("Write down");
    expect(html).not.toContain("Turn away");
  });
});
