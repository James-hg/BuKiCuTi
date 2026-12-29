import { describe, expect, it } from "vitest";
import { brothSteps, type BrothStep } from "../game/content/menu";
import { BrothSteps, MIXED_STEPS, STEP_NAMES, StepList } from "./BrothSteps";
import { ignoreHeldEnter } from "./keys";
import { draw, held, words } from "./StovePanel.fake";

const TRY = "Try this order, 10 min";

/** The list as it stands with these chosen, and what a press would change. */
function list(chosen: readonly BrothStep[] = [], waiting = false) {
  let next = chosen;
  const tried: (readonly BrothStep[])[] = [];
  const made = draw(() =>
    StepList({
      chosen,
      waiting,
      onChosen: (to) => {
        next = to;
      },
      onTry: (steps) => tried.push(steps),
    }),
  );
  return {
    ...made,
    tried,
    pressed(name: string): readonly BrothStep[] {
      next = chosen;
      made.press(name);
      return next;
    },
  };
}

/** The names of the step buttons, in the order they lie. */
const names = (html: string) =>
  [...html.matchAll(/<button[^>]*aria-label="([^"]+)"/g)].map(([, name]) => name);

describe("the steps of the broth", () => {
  it("start mixed, not in the right order, and the same on every visit", () => {
    expect([...MIXED_STEPS].sort()).toEqual([...brothSteps].sort());
    expect(MIXED_STEPS).not.toEqual(brothSteps);
    const first = draw(() => BrothSteps({ onTry: () => {}, waiting: false })).html;
    expect(names(first)).toEqual(MIXED_STEPS.map((step) => STEP_NAMES[step]));
    expect(names(draw(() => BrothSteps({ onTry: () => {}, waiting: false })).html)).toEqual(
      names(first),
    );
  });

  it("are added one after another, and taken out by a second press", () => {
    const one = list().pressed("Brown the onions");
    expect(one).toEqual(["brownOnions"]);
    const two = list(one).pressed("Add the beef bones");
    expect(two).toEqual(["brownOnions", "addBones"]);
    expect(list(two).pressed("Step 1: Brown the onions")).toEqual(["addBones"]);
  });

  it("say their place by number and by name", () => {
    const { html } = list(["addWater", "brownOnions"]);
    expect(names(html)).toEqual([
      "Add the beef bones",
      "Let it simmer",
      "Step 1: Pour in cold water",
      "Step 2: Brown the onions",
    ]);
  });

  it("cannot be tried until all four are chosen", () => {
    const made = list(brothSteps.slice(0, 3));
    expect(held(made.html, TRY)).toBe(true);
    expect(words(made.html)).toContain("Choose all four steps, in order.");
    made.press(TRY);
    expect(made.tried).toEqual([]);
  });

  it("are tried once, with all four, on a double click or a held Enter", () => {
    const made = list(MIXED_STEPS);
    expect(held(made.html, TRY)).toBe(false);
    made.press(TRY);
    made.press(TRY, 2);
    expect(made.tried).toEqual([MIXED_STEPS]);
    expect(made.button(TRY).props.onKeyDown).toBe(ignoreHeldEnter);
    for (const step of MIXED_STEPS) {
      const name = `Step ${MIXED_STEPS.indexOf(step) + 1}: ${STEP_NAMES[step]}`;
      expect(made.button(name).props.onKeyDown).toBe(ignoreHeldEnter);
    }
  });

  it("stay as they are, focusable, while the player is at work", () => {
    const made = list(brothSteps, true);
    expect(made.pressed("Step 1: Brown the onions")).toEqual(brothSteps);
    made.press(TRY);
    expect(made.tried).toEqual([]);
    expect(made.html.match(/aria-disabled="true"/g)).toHaveLength(5);
    expect(made.html).not.toMatch(/<button[^>]*\sdisabled/);
    expect(words(made.html)).toContain("Wait until this batch is done.");
  });
});
