import { describe, expect, it } from "vitest";
import { shop, street } from "../game/content/scenes";
import { Game } from "../game/core/game";
import type { GameSnapshot } from "../game/core/snapshot";
import { NO_UI, nextUi, type UiAction, type UiState } from "./uiState";

const [entry] = street.sites;
const [exit, fridge] = shop.sites;
const base = new Game().snapshot();

const show = (changed: Partial<GameSnapshot>): UiAction => ({
  type: "show",
  ui: { ...base, scene: "shop", ...changed },
});
const used = (focused: boolean): UiAction => ({ type: "used", focused });
const after = (...actions: UiAction[]): UiState => actions.reduce(nextUi, NO_UI);

describe("which prompt takes focus", () => {
  it("is not one the player walked up to", () => {
    expect(after(show({}), show({ prompt: exit })).takeFocus).toBe(false);
  });

  it.each([true, false])(
    "is the one back after a closed panel, opened with focus on the prompt: %s",
    (focused) => {
      const state = after(
        show({ prompt: fridge }),
        used(focused),
        show({ panel: "fridge" }),
        show({ prompt: fridge }),
      );
      expect(state.ui?.prompt).toBe(fridge);
      expect([state.takeFocus, state.carry]).toEqual([true, false]);
    },
  );

  it.each([true, false])("is the one past a door only if the last had it: %s", (focused) => {
    const state = after(
      show({ scene: "street", prompt: entry }),
      used(focused),
      show({ scene: "street" }),
      show({ prompt: exit }),
    );
    expect(state.takeFocus).toBe(focused);
  });

  it("is not a later one, once focus was handed on", () => {
    const state = after(
      show({ scene: "street", prompt: entry }),
      used(true),
      show({ scene: "street" }),
      show({ prompt: exit }),
      show({}),
      show({ prompt: fridge }),
    );
    expect(state.takeFocus).toBe(false);
  });

  // Time runs, so the same prompt comes again in newer and newer snapshots.
  it.each([true, false])("is decided once, and newer snapshots keep it: %s", (focused) => {
    const state = after(
      show({ scene: "street", prompt: entry }),
      used(focused),
      show({ scene: "street" }),
      show({ prompt: exit }),
      show({ prompt: exit, now: base.now + 1 }),
      show({ prompt: exit, now: base.now + 2 }),
    );
    expect(state.takeFocus).toBe(focused);
    expect(state.ui?.now).toBe(base.now + 2);
  });

  it("is the next one, after a sheet that shut with nothing to offer", () => {
    const shut = [show({ panel: "guests" }), show({})];
    expect(after(...shut, show({ prompt: fridge })).takeFocus).toBe(true);
    expect(after(...shut, show({ prompt: fridge }), show({}), show({ prompt: exit })).takeFocus).toBe(false);
  });

  it("is forgotten when the game goes away", () => {
    expect(after(show({ panel: "fridge" }), { type: "reset" })).toBe(NO_UI);
  });
});
