import { describe, expect, it } from "vitest";
import { starterFridge } from "../game/content/fridge";
import { shop, street } from "../game/content/scenes";
import type { UiSnapshot } from "../game/types";
import { NO_UI, nextUi, type UiAction, type UiState } from "./uiState";

const [entry] = street.sites;
const [exit, fridge] = shop.sites;

const show = (ui: Partial<UiSnapshot>): UiAction => ({
  type: "show",
  ui: { scene: "shop", prompt: null, fridge: null, carried: null, ...ui },
});
const used = (focused: boolean): UiAction => ({ type: "used", focused });
const after = (...actions: UiAction[]): UiState => actions.reduce(nextUi, NO_UI);

describe("which prompt takes focus", () => {
  it("is not one the player walked up to", () => {
    expect(after(show({}), show({ prompt: exit })).takeFocus).toBe(false);
  });

  it.each([true, false])(
    "is the one back after the fridge, opened with focus on the prompt: %s",
    (focused) => {
      const state = after(
        show({ prompt: fridge }),
        used(focused),
        show({ fridge: starterFridge }),
        show({ prompt: fridge }),
      );
      expect(state).toEqual({
        ui: { scene: "shop", prompt: fridge, fridge: null, carried: null },
        takeFocus: true,
        carry: false,
      });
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

  it("is forgotten when the game goes away", () => {
    expect(after(show({ fridge: starterFridge }), { type: "reset" })).toBe(NO_UI);
  });
});
