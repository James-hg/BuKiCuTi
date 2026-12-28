import { describe, expect, it, vi } from "vitest";
import type { Command } from "../core/commands";
import { Game } from "../core/game";
import { gameInShop, openAt } from "../core/game.fake";
import type { GameSnapshot } from "../core/snapshot";
import { crateHasBoxes, mountGame, publisher } from "./mount";

describe("publisher", () => {
  const watched = () => {
    const game = new Game();
    const onUi = vi.fn<(game: GameSnapshot) => void>();
    const publish = publisher(game, onUi);
    publish();
    return { game, onUi, publish };
  };

  it("passes on the new game, then nothing until it changes", () => {
    const { game, onUi, publish } = watched();
    publish();
    game.tick(0.1);
    publish();
    expect(onUi.mock.calls).toEqual([[game.snapshot()]]);
  });

  it("passes on a command's change on the next call", () => {
    const { game, onUi, publish } = watched();
    game.dispatch({ type: "walk", goal: { x: 8, y: 7 } });
    publish();
    expect(onUi).toHaveBeenCalledTimes(2);
  });

  it("passes on each game minute, once", () => {
    const { game, onUi, publish } = watched();
    // Just over a second, which is two game minutes.
    for (let i = 0; i < 61; i++) {
      game.tick(1 / 60);
      publish();
    }
    expect(onUi.mock.calls.map(([snapshot]) => snapshot.now)).toEqual([420, 421, 422]);
  });

  it("says nothing of a refused command", () => {
    const { game, onUi, publish } = watched();
    expect(game.dispatch({ type: "interact" }).ok).toBe(false);
    publish();
    expect(onUi).toHaveBeenCalledTimes(1);
  });
});

describe("the boxes by the door", () => {
  const must = (game: Game, command: Command) =>
    expect(game.dispatch(command)).toEqual({ ok: true });
  const lotId = "order-1/harbour-mushrooms-500g";

  /** One order of 500 g on its way, and the desk open. */
  function ordered(): Game {
    const game = gameInShop();
    openAt(game, "orders");
    must(game, {
      type: "placeOrder",
      supplierId: "harbour",
      basket: { "harbour-mushrooms-500g": 1 },
    });
    return game;
  }

  it("are not there in a new game, nor while an order is on its way", () => {
    expect(crateHasBoxes(new Game())).toBe(false);
    expect(crateHasBoxes(ordered())).toBe(false);
  });

  it("come the minute a delivery does, wherever the player is", () => {
    const game = ordered();
    must(game, { type: "closePanel" });
    game.shopkeeper.enter(new Game().shopkeeper.scene, { x: 8, y: 10 });
    while (game.clock.now < game.orderBook.orders[0].arrivesAt - 1) game.tick(0.5);
    expect(crateHasBoxes(game)).toBe(false);
    game.tick(0.5);
    expect(crateHasBoxes(game)).toBe(true);
  });

  it("stay until nothing waits and the last gram is out of the crate", () => {
    const game = ordered();
    must(game, { type: "waitForDelivery" });
    openAt(game, "crate");
    must(game, { type: "receiveOrder", orderId: "order-1" });
    expect(crateHasBoxes(game)).toBe(true);
    must(game, { type: "take", from: "crate", lotId, grams: 499 });
    expect(crateHasBoxes(game)).toBe(true);
    must(game, { type: "take", from: "crate", lotId, grams: 1 });
    expect(crateHasBoxes(game)).toBe(false);
    must(game, { type: "put", to: "crate" });
    expect(crateHasBoxes(game)).toBe(true);
  });

  it("stay for a second order still waiting, with the crate empty", () => {
    const game = ordered();
    must(game, {
      type: "placeOrder",
      supplierId: "harbour",
      basket: { "harbour-napa-cabbage-1kg": 1 },
    });
    must(game, { type: "waitForDelivery" });
    openAt(game, "crate");
    must(game, { type: "receiveOrder", orderId: "order-1" });
    must(game, { type: "take", from: "crate", lotId, grams: 500 });
    expect(game.kitchen.crate.grams).toBe(0);
    expect(crateHasBoxes(game)).toBe(true);
  });
});

describe("mountGame", () => {
  it("refuses every command before the game is ready, and after dispose", async () => {
    const [onError, onUi] = [vi.fn(), vi.fn()];
    // Nothing is loaded yet, so the host is not touched.
    const game = mountGame({} as HTMLElement, onError, onUi);
    const refused = { ok: false, reason: "notNow" };
    expect(game.dispatch({ type: "walk", goal: { x: 8, y: 7 } })).toEqual(refused);
    game.dispose();
    expect(game.dispatch({ type: "interact" })).toEqual(refused);
    await vi.dynamicImportSettled();
    expect(game.dispatch({ type: "interact" })).toEqual(refused);
    expect([onError.mock.calls, onUi.mock.calls]).toEqual([[], []]);
  });
});
