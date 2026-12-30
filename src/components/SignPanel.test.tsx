import { describe, expect, it, vi } from "vitest";
import type { Game } from "../game/core/game";
import { openAt } from "../game/core/game.fake";
import { opened, withBroth } from "./ShopNews.fake";
import { SignPanel, whyShut } from "./SignPanel";
import { draw, held, words } from "./StovePanel.fake";

function sheet(game: Game) {
  const spy = vi.fn(game.dispatch.bind(game));
  return { ...draw(() => SignPanel({ game: game.snapshot(), dispatch: spy })), spy };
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

const buttons = (html: string) =>
  [...html.matchAll(/<button[^>]*class="[^"]*turn[^"]*"[^>]*>(.*?)<\/button>/g)].map(([, text]) => words(text));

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
