import { describe, expect, it, vi } from "vitest";
import { Game } from "../core/game";
import type { GameSnapshot } from "../core/snapshot";
import { mountGame, publisher } from "./mount";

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
