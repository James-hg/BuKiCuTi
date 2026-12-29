import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Game } from "../game/core/game";
import type { GameSnapshot } from "../game/core/snapshot";
import type { Visit } from "../save/keeper";
import { isContinueKey, PauseScreen } from "./PauseScreen";

// Opening on top of a sheet, focus, and continuing on a key's release need a
// real dialog: those are checked in a browser.
const base = new Game().snapshot();
const render = (changed: Partial<GameSnapshot> = {}, visit: Partial<Visit> = {}) =>
  renderToStaticMarkup(
    <PauseScreen
      game={{ ...base, ...changed }}
      visit={{ awayMs: null, problem: null, ...visit }}
      onContinue={() => {}}
      onStartOver={() => {}}
      onRetry={() => {}}
    />,
  );

/** The text of the element with this id. */
const byId = (html: string, id: string) =>
  html
    .match(new RegExp(`<(h2|div) id="${id}"[^>]*>(.*?)</\\1>`))![2]
    .replace(/<\/p><p>/g, " | ")
    .replace(/<[^>]+>/g, "");

describe("PauseScreen", () => {
  it("is a dialog named Paused, opened only by the browser", () => {
    const html = render();
    const labelledBy = html.match(/<dialog[^>]*aria-labelledby="([^"]+)"/)![1];
    expect(byId(html, labelledBy)).toBe("Paused");
    expect(html).not.toMatch(/<dialog[^>]*\sopen(=|\s|>)/);
  });

  it("says the day, the time and the cash, as its description", () => {
    const html = render({ day: 3, minuteOfDay: 12 * 60 + 7, cashCents: 2300 });
    const describedBy = html.match(/<dialog[^>]*aria-describedby="([^"]+)"/)![1];
    expect(byId(html, describedBy)).toBe("Day 3 · 12:05 PM | $23.00");
  });

  it("has Continue, with P and Escape as its shortcuts, and a small Start over", () => {
    const html = render();
    expect(html.match(/<button /g)).toHaveLength(2);
    expect(html).toMatch(
      /<button [^>]*type="button"[^>]*aria-keyshortcuts="P Escape"[^>]*><span>Continue<\/span><kbd[^>]*aria-hidden="true"[^>]*>P<\/kbd><\/button><button [^>]*type="button"[^>]*>Start over<\/button>/,
    );
  });

  it.each([
    ["unreadable", "could not be read. It is set aside"],
    ["unavailable", "cannot be saved here"],
  ] as const)("says what is wrong with a save that is %s, and still continues", (problem, words) => {
    const html = render({}, { problem });
    expect(html).toContain(words);
    expect(html).toContain("Day 1");
    expect(html).toContain(">Continue</span>");
  });

  it("only offers to try again while another tab has the game", () => {
    const html = render({ day: 3 }, { problem: "openElsewhere" });
    expect(html).toContain("open in another tab");
    expect(html.match(/<button /g)).toHaveLength(1);
    expect(html).toContain(">Try again</button>");
    expect(html).not.toMatch(/Continue|Start over|aria-keyshortcuts|Day 3|\$/);
  });
});

describe("isContinueKey", () => {
  const key = (fields: Partial<KeyboardEvent> = {}) =>
    ({
      key: "p",
      repeat: false,
      ctrlKey: false,
      metaKey: false,
      altKey: false,
      target: null,
      ...fields,
    }) as KeyboardEvent;

  it.each(["p", "P", "Escape"])("takes a fresh press of %s", (pressed) => {
    expect(isContinueKey(key({ key: pressed }))).toBe(true);
  });

  it.each([
    ["a held P", { repeat: true }],
    ["a held Escape", { key: "Escape", repeat: true }],
    ["Ctrl+P", { ctrlKey: true }],
    ["Cmd+P", { metaKey: true }],
    ["Alt+P", { altKey: true }],
    ["E", { key: "e" }],
    ["Enter, which the button handles", { key: "Enter" }],
  ])("ignores %s", (_, fields) => {
    expect(isContinueKey(key(fields))).toBe(false);
  });
});
