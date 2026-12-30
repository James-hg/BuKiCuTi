import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Game } from "../game/core/game";
import type { GameSnapshot } from "../game/core/snapshot";
import type { Visit } from "../save/keeper";
import { isContinueKey, type NightSave, PauseScreen } from "./PauseScreen";

// Opening on top of a sheet, focus, and continuing on a key's release need a
// real dialog: those are checked in a browser.
const fresh = new Game().snapshot();
/** A game in the story, where nothing more is asked. */
const base: GameSnapshot = { ...fresh, story: { ...fresh.story, joined: true } };
const render = (
  changed: Partial<GameSnapshot> = {},
  visit: Partial<Visit> = {},
  saved: NightSave | null = null,
) =>
  renderToStaticMarkup(
    <PauseScreen
      game={{ ...base, ...changed }}
      visit={{ awayMs: null, problem: null, ...visit }}
      saved={saved}
      onContinue={() => {}}
      onNextMorning={() => {}}
      onStartOver={() => {}}
      onRetry={() => {}}
      onBegin={() => {}}
      onDecline={() => {}}
      onJournal={() => {}}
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
    expect(byId(html, describedBy)).toBe("Day 3 · 12:05 PM | ¥23.00");
  });

  it("has Continue, with P and Escape as its shortcuts, the journal and a small Start over", () => {
    const html = render();
    expect(html.match(/<button /g)).toHaveLength(3);
    expect(html).toMatch(
      /<button [^>]*type="button"[^>]*aria-keyshortcuts="P Escape"[^>]*><span>Continue<\/span><kbd[^>]*aria-hidden="true"[^>]*>P<\/kbd><\/button><button [^>]*type="button"[^>]*>Journal<\/button><button [^>]*type="button"[^>]*>Start over<\/button>/,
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
    expect(html).not.toMatch(/Continue|Start over|aria-keyshortcuts|Day 3|¥/);
  });
});

const WEEKS_2 = 14 * 24 * 60 * 60 * 1000;

describe("PauseScreen after a night", () => {
  it.each([
    ["saving", "Saving…"],
    ["saved", "Saved. You can close this window."],
    ["failed", "could not be saved"],
  ] as const)("says that the night is %s", (saved, said) => {
    expect(render({}, {}, saved)).toContain(said);
  });

  it("says a failed save once", () => {
    const html = render({}, { problem: "unavailable" }, "failed");
    expect(html).not.toContain("cannot be saved here");
  });
});

describe("PauseScreen after weeks away", () => {
  it("offers the next morning first, and going on where they were", () => {
    const html = render({ day: 3 }, { awayMs: WEEKS_2 });
    expect(html).toContain(">Welcome back</h2>");
    expect(html).toContain("¥40.00");
    expect(html).toContain("Food: none");
    expect(html).toContain("Waiting: nothing");
    expect(html).toContain("Next: Learn the Sichuan broth.");
    expect(html).toMatch(/>Start the next morning<\/button><button [^>]*><span>Continue where I was<\/span>/);
  });

  it("is the usual pause just under two weeks", () => {
    const html = render({}, { awayMs: WEEKS_2 - 1 });
    expect(html).toContain(">Paused</h2>");
    expect(html).not.toContain("next morning");
  });

  it("offers nothing while another tab has the game", () => {
    expect(render({}, { awayMs: WEEKS_2, problem: "openElsewhere" })).not.toContain("next morning");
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

describe("PauseScreen for an older game", () => {
  it("says the shop has a story now, with Begin and Not now", () => {
    const html = render({ story: { ...fresh.story, joined: null } });
    expect(html).toContain("Your shop has a story now.");
    expect(html).toContain(">Begin</button>");
    expect(html).toContain(">Not now</button>");
  });

  it.each([true, false])("asks nothing once joined is %s, and still has the journal", (joined) => {
    const html = render({ story: { ...fresh.story, joined } });
    expect(html).not.toContain("Your shop has a story now.");
    expect(html).not.toContain(">Begin</button>");
    expect(html).toContain(">Journal</button>");
  });
});
