import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Game } from "../game/core/game";
import type { GameSnapshot } from "../game/core/snapshot";
import { DayResults, nextTask } from "./DayResults";
import { food, words } from "./StovePanel.fake";

const base = new Game().snapshot();
const snapshot = (changed: Partial<GameSnapshot> = {}): GameSnapshot => ({ ...base, ...changed });
const render = (changed: Partial<GameSnapshot>) =>
  words(renderToStaticMarkup(<DayResults game={snapshot(changed)} />));

const held = { ...base.shop, closesAt: 900 };

describe("DayResults", () => {
  it("shows who was served and lost, and where the money and food went", () => {
    const html = render({
      shop: held,
      result: {
        served: 5,
        lost: { waitedTooLong: 1, notAsked: 2 },
        soldCents: 5300,
        cafeCents: 0,
        foodCents: 1800,
        orderedCents: 2650,
        teaCents: 0,
        binnedGrams: 250,
      },
    });
    for (const line of [
      "Guests served 5",
      "Guests lost 3",
      "1 gave up waiting for their food",
      "2 left before being asked",
      "Sales ¥53.00",
      "What that food had cost ¥18.00",
      "What is left of it ¥35.00",
      "Spent on orders ¥26.50",
      "Thrown away 250 g",
    ]) {
      expect(html).toContain(line);
    }
    expect(html).not.toMatch(/profit|tea/i);
  });

  it("has a line for tea on a day when some was bought", () => {
    expect(render({ shop: held, result: { ...base.result, teaCents: 200 } })).toContain("Spent on tea ¥2.00");
  });

  it("shows no results when no lunch was held", () => {
    const html = render({});
    expect(html).toContain("No lunch was held today");
    expect(html).not.toContain("Guests served");
  });
});

/** A game with the broth learned, and this much of each food on the island. */
const kitchen = (contents = [food("onions", 500), food("beefBones", 1000), food("napaCabbage", 500)]) => ({
  recipe: { ...base.recipe, learned: true },
  island: { ...base.island, contents },
});
const tray = { id: "tray-1", potId: "garden", portions: [food("napaCabbage", 250)] } as const;
const stove = { ...base.stove, servings: 8 };
const lunch = { ...base.shop, mayOpen: true, practice: false };

describe("nextTask", () => {
  const order = { id: "order-1", supplierId: "harbour", lines: [], totalCents: 0, placedAt: 0, receivedAt: null };

  it.each<[string, Partial<GameSnapshot>]>([
    ["Learn the Sichuan broth.", {}],
    ["Collect the delivery by the door.", { ...kitchen(), orders: [{ ...order, arrivesAt: 0 }] }],
    ["Cook a batch of broth.", kitchen()],
    ["Order food.", kitchen([])],
    ["Order food.", { ...kitchen([]), stove }],
    ["Portion a few trays.", { ...kitchen(), stove }],
    ["Open the shop.", { ...kitchen(), stove, trays: [tray], shop: lunch }],
    ["Wash up.", { ...kitchen(), stove, trays: [tray], shop: { ...lunch, phase: "closed" }, dishes: { clean: 7, dirty: 1 } }],
  ])("suggests: %s", (task, changed) => {
    expect(nextTask(snapshot(changed))).toBe(task);
  });

  it("is nothing when there is nothing to do", () => {
    const closed = { ...base.shop, phase: "closed" as const };
    expect(nextTask(snapshot({ ...kitchen(), stove, trays: [tray], shop: closed }))).toBeNull();
  });

  it("does not suggest an order that is on its way or cannot be paid for", () => {
    const coming = { ...kitchen([]), orders: [{ ...order, arrivesAt: base.now + 60 }] };
    expect(nextTask(snapshot(coming))).toBeNull();
    expect(nextTask(snapshot({ ...kitchen([]), shop: { ...base.shop, stuck: true } }))).toBeNull();
  });
});
