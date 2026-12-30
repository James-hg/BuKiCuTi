import { describe, expect, it, vi } from "vitest";
import type { Game } from "../game/core/game";
import { openAt } from "../game/core/game.fake";
import { minutes, opened, withBroth } from "./ShopNews.fake";
import { nightWarnings, SignPanel, whyShut } from "./SignPanel";
import { draw, food, held, words } from "./StovePanel.fake";

function sheet(game: Game) {
  const spy = vi.fn(game.dispatch.bind(game));
  const onSleep = vi.fn<(save: boolean) => void>();
  return { ...draw(() => SignPanel({ game: game.snapshot(), dispatch: spy, onSleep, onReadPage: () => {} })), spy, onSleep };
}

/** A morning after the practice day, at this time of day. */
function morning(minute = 11 * 60, change: (game: Game) => void = () => {}): Game {
  const game = withBroth();
  game.day.practice = false;
  game.clock.load({ now: minute, spare: 0 });
  openAt(game, "sign");
  change(game);
  return game;
}

/** The words of each button on the sign, the night's left out. */
const buttons = (html: string) => everyButton(html).filter((name) => !name.startsWith("Sleep"));
const everyButton = (html: string) =>
  [...html.matchAll(/<button[^>]*class="[^"]*turn[^"]*"[^>]*>(.*?)<\/button>/g)].map(([, text]) =>
    words(text).replace("&amp;", "&"),
  );

describe("the sign before opening", () => {
  it("has one choice on the practice day: two hours, three guests", () => {
    const game = withBroth();
    openAt(game, "sign");
    const { html, button } = sheet(game);
    expect(buttons(html)).toHaveLength(1);
    expect(buttons(html)[0]).toMatch(/^Open for 2 hours, 3 guests 7:\d\d AM to 9:\d\d AM$/);
    expect(button).toBeDefined();
  });

  it("has a full and a short lunch after it, with how long and until when", () => {
    expect(buttons(sheet(morning()).html)).toEqual([
      "Full lunch, about 8 min 11:00 AM to 3:00 PM",
      "Short lunch, about 4 min 11:00 AM to 1:00 PM",
    ]);
    // Neither runs past 3 PM.
    expect(buttons(sheet(morning(14 * 60)).html)).toEqual([
      "Full lunch, about 2 min 2:00 PM to 3:00 PM",
      "Short lunch, about 2 min 2:00 PM to 3:00 PM",
    ]);
  });

  it("opens at one press and closes the sheet", () => {
    const game = morning();
    const { find, spy } = sheet(game);
    const short = find(({ type, props }) => type === "button" && JSON.stringify(props.children).includes("Short"))!;
    const click = short.props.onClick as (event: { detail: number }) => void;
    click({ detail: 2 });
    expect(spy).not.toHaveBeenCalled();
    click({ detail: 1 });
    expect(spy.mock.calls).toEqual([[{ type: "openShop", hours: 2 }], [{ type: "closePanel" }]]);
    expect([game.day.phase, game.panel]).toEqual(["open", null]);
  });

  it.each([
    ["too early", 9 * 60, () => {}, "Too early. Lunch can start from 11:00 AM."],
    ["too late", 14 * 60 + 1, () => {}, "Too late. Lunch had to start by 2:00 PM."],
    ["no broth", 11 * 60, (game: Game) => game.kitchen.stove.pourAway(), "There is no broth. Cook a batch at the stove first."],
    [
      "broth still simmering",
      11 * 60,
      (game: Game) => {
        game.kitchen.stove.pourAway();
        game.kitchen.stove.simmer(game.clock.now);
      },
      "The broth is not ready until 12:30 PM.",
    ],
  ])("says why beforehand when %s, and does nothing", (_, minute, change, why) => {
    const game = morning(minute, change);
    const { html, find, spy } = sheet(game);
    expect(words(html)).toContain(why);
    expect(html.match(/aria-disabled="true"/g)).toHaveLength(2);
    const short = find(({ type }) => type === "button")!;
    (short.props.onClick as (event: { detail: number }) => void)({ detail: 1 });
    expect(spy).not.toHaveBeenCalled();
  });

  it("says when it is too late to practise today", () => {
    const game = withBroth();
    game.clock.load({ now: 22 * 60 + 1, spare: 0 });
    expect(whyShut(game.snapshot())).toBe("It is too late to open today.");
  });
});

describe("the sign once open", () => {
  it("offers to close early, and says tickets are still served", () => {
    const game = opened();
    openAt(game, "sign");
    const { html, find, spy } = sheet(game);
    expect(words(html)).toContain("Close early");
    expect(words(html)).toContain("Guests with a ticket are still served.");
    expect(held(html, "Close early")).toBe(false);
    const button = find(({ type }) => type === "button")!;
    (button.props.onClick as (event: { detail: number }) => void)({ detail: 1 });
    expect(spy.mock.calls).toEqual([[{ type: "closeShop" }], [{ type: "closePanel" }]]);
    openAt(game, "sign");
    expect(words(sheet(game).html)).toContain("The shop is closed for the day.");
  });
});

/** Clicks the sign's button that starts with these words. */
function press({ find }: ReturnType<typeof sheet>, name: string, detail = 1): void {
  const found = find(({ type, props }) => type === "button" && JSON.stringify(props.children).includes(name))!;
  (found.props.onClick as (event: { detail: number }) => void)({ detail });
}

/** A day whose lunch is over, with the sign open. */
function closed(): Game {
  const game = opened();
  openAt(game, "sign");
  game.dispatch({ type: "closeShop" });
  return game;
}

describe("the sign at the end of the day", () => {
  it("shows how the day went, then both ways to sleep", () => {
    const { html } = sheet(closed());
    expect(words(html)).toContain("Guests served 0");
    expect(everyButton(html)).toEqual(["Sleep & continue", "Sleep & save"]);
  });

  it("offers sleep on a morning with no lunch, and says what that costs", () => {
    const { html } = sheet(morning());
    expect(words(html)).toContain("With no lunch there is no income today.");
    expect(everyButton(html).slice(2)).toEqual(["Sleep & continue", "Sleep & save"]);
    expect(words(html)).not.toContain("Guests served");
  });

  it("does not offer it while the shop is open", () => {
    const game = opened();
    openAt(game, "sign");
    expect(words(sheet(game).html)).not.toContain("Sleep");
  });

  it("asks for one night at one press, saved or not", () => {
    const drawn = sheet(closed());
    press(drawn, "Sleep & continue", 2);
    expect(drawn.onSleep).not.toHaveBeenCalled();
    press(drawn, "Sleep & continue");
    press(drawn, "Sleep & save");
    expect(drawn.onSleep.mock.calls).toEqual([[false], [true]]);
  });

  it("says what the night does to what is left out, and holds nothing back", () => {
    const game = closed();
    game.kitchen.stove.pourAway();
    expect(nightWarnings(game.snapshot())).toEqual([]);
    game.kitchen.crate.add(food("onions", 500));
    game.kitchen.stove.servings = 3;
    game.shopkeeper.hands = food("beefBones", 500);
    const lines = nightWarnings(game.snapshot());
    expect(lines).toHaveLength(3);
    expect(lines[1]).toBe("The broth is poured away at 7:00 AM.");
    const { html } = sheet(game);
    for (const line of lines) expect(words(html)).toContain(line);
    expect(html).not.toContain('aria-disabled="true"');
  });

  it("leaves dirty dishes for the morning", () => {
    const game = closed();
    game.kitchen.dishes.use();
    game.kitchen.dishes.dirty = 1;
    game.dispatch({ type: "sleep" });
    expect([game.clock.day, game.clock.minuteOfDay, game.kitchen.dishes.dirty]).toEqual([2, 7 * 60, 1]);
    minutes(game, 1);
    expect(game.kitchen.dishes.dirty).toBe(1);
  });
});

describe("the café next door", () => {
  /** A player with nothing to cook and nothing to buy it with. */
  function broke(minute: number): Game {
    const game = morning(minute);
    game.kitchen.stove.pourAway();
    game.cashbook.record({ id: "spent", at: game.clock.now, reason: "order", cents: -game.cashbook.balanceCents });
    return game;
  }

  it("offers an afternoon's work in the morning, which pays and costs the lunch", () => {
    const game = broke(8 * 60);
    const drawn = sheet(game);
    expect(words(drawn.html)).toContain("¥20.00. Back at 3:00 PM, no lunch today.");
    press(drawn, "Help at the café next door");
    expect([game.cashbook.balanceCents, game.clock.minuteOfDay, game.day.phase, game.panel]).toEqual([
      2000, 15 * 60, "closed", "sign",
    ]);
    const after = words(sheet(game).html);
    expect(after).toContain("The café next door paid ¥20.00.");
    expect(after).toContain("No lunch was held today");
  });

  it("says to come back tomorrow later in the day", () => {
    const { html } = sheet(broke(15 * 60));
    expect(words(html)).toContain("The café next door needs help tomorrow morning.");
    expect(words(html)).not.toContain("Help at the café next door");
  });

  it("is not mentioned to a player who can cook", () => {
    expect(words(sheet(morning()).html)).not.toContain("café");
  });
});
