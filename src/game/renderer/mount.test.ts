import { describe, expect, it, vi } from "vitest";
import { starterFridge } from "../content/fridge";
import { shop } from "../content/scenes";
import type { UiSnapshot } from "../types";
import { whenChanged } from "./mount";

const [exit, fridge] = shop.sites;
const base: UiSnapshot = { scene: "shop", prompt: null, fridge: null };

describe("whenChanged", () => {
  it.each<[string, UiSnapshot]>([
    ["the scene", { ...base, scene: "street" }],
    ["the prompt", { ...base, prompt: exit }],
    ["the fridge", { ...base, fridge: starterFridge }],
  ])("passes on a change of %s alone, both ways", (_, changed) => {
    const onUi = vi.fn();
    const publish = whenChanged(onUi);
    for (const state of [base, changed, base]) publish(state);
    expect(onUi.mock.calls).toEqual([[base], [changed], [base]]);
  });

  it("drops a snapshot with nothing new in it", () => {
    const onUi = vi.fn();
    const publish = whenChanged(onUi);
    const state = { ...base, prompt: fridge };
    publish(state);
    publish({ ...state });
    expect(onUi).toHaveBeenCalledTimes(1);
  });
});
