import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { Game } from "../game/core/game";
import type { GameSnapshot } from "../game/core/snapshot";
import { StatusBar } from "./StatusBar";

// Its place, and clicks passing through it, are checked in a browser.
const base = new Game().snapshot();
const render = (changed: Partial<GameSnapshot> = {}) =>
  renderToStaticMarkup(<StatusBar game={{ ...base, ...changed }} />);

/** The text of each line. */
const lines = (html: string) => [...html.matchAll(/<p>(.*?)<\/p>/g)].map(([, text]) => text);

it("says the day, the time and the cash of a new game", () => {
  expect(lines(render())).toEqual(["Day 1 · 7:00 AM", "$40.00"]);
});

it.each([
  [424, "Day 1 · 7:00 AM"],
  [425, "Day 1 · 7:05 AM"],
  [429, "Day 1 · 7:05 AM"],
])("shows minute %i in steps of five, rounded down", (minuteOfDay, text) => {
  expect(lines(render({ minuteOfDay }))[0]).toBe(text);
});

it("shows a new day from midnight", () => {
  expect(lines(render({ day: 2, minuteOfDay: 0 }))[0]).toBe("Day 2 · 12:00 AM");
});

it("shows the cash left after spending", () => {
  expect(lines(render({ cashCents: 2300 }))[1]).toBe("$23.00");
});

it("is not a live region", () => {
  expect(render()).not.toMatch(/aria-live|role="(status|alert|timer|log)"/);
});
