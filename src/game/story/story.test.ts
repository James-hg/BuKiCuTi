import { describe, expect, it } from "vitest";
import fixture from "../../save/day3.fixture.json";
import { BUSY_GAP } from "../content/story";
import type { Command, Refusal } from "../core/commands";
import type { Game } from "../core/game";
import { gameInShop, openAt, scenes } from "../core/game.fake";
import { loadGame, saveGame } from "../core/save";
import { drawVisits, guestState } from "../service/guests";
import { Story } from "./story";

const must = (game: Game, command: Command) => expect([command, game.dispatch(command)]).toEqual([command, { ok: true }]);
const refused = (game: Game, command: Command, reason: Refusal) => {
  const before = JSON.stringify(saveGame(game));
  expect([command, game.dispatch(command)]).toEqual([command, { ok: false, reason }]);
  expect(JSON.stringify(saveGame(game))).toBe(before);
};
const until = (game: Game, met: () => boolean) => {
  for (let i = 0; i < 20_000 && !met(); i++) game.tick(1);
  expect(met()).toBe(true);
};
const story = (game: Game) => game.snapshot().story;
const copyOf = (game: Game) => JSON.parse(JSON.stringify(saveGame(game)));
const reload = (game: Game) => loadGame(copyOf(game), scenes)!;

function open(game: Game, hours = 4) {
  // Broth out of nowhere: cooking it is tested elsewhere.
  game.kitchen.stove.load({ ...game.kitchen.stove.save(), servings: 8 });
  until(game, () => game.day.mayOpen(game.clock.minuteOfDay));
  openAt(game, "sign");
  must(game, { type: "openShop", hours });
}

/** Looks after the first `count` guests to the end, without walking or cooking. The rest are never asked. */
function serveUntilClosed(game: Game, count = Infinity) {
  const fed = new Set<string>();
  until(game, () => {
    const { guests, clock, cashbook } = game;
    const { now } = clock;
    const asked = guests.toAsk(now);
    if (asked && (fed.size < count || fed.has(asked.id))) {
      fed.add(asked.id);
      guests.takeOrder(asked, asked.wants, now);
    }
    const seated = guests.atTable(now);
    const state = seated && guestState(seated, now);
    if (state === "seated") guests.serve(seated!, now);
    if (state === "done") {
      cashbook.record({ id: `sale-${seated!.id}`, at: now, reason: "sale", cents: 700 });
      guests.leave(seated!, "paid", now);
      guests.clearTable(now);
    }
    return !game.day.inService;
  });
}
function lunch(game: Game, count = Infinity) {
  open(game);
  serveUntilClosed(game, count);
}
/** Sleeps to the next 7 AM. */
function night(game: Game) {
  openAt(game, "sign");
  must(game, { type: "sleep" });
}
function joined(seed = 1) {
  const game = gameInShop(seed);
  must(game, { type: "beginStory", shopName: "Two Pots" });
  return game;
}
/** Joined, and on the first morning of chapter 2. */
function chapterTwo(seed = 1) {
  const game = joined(seed);
  lunch(game);
  night(game);
  expect(story(game)).toMatchObject({ chapter: 2, lineSince: null });
  return game;
}
/** On the evening the line became a matter to decide: day 2. */
function lineFormed(seed = 1) {
  const game = chapterTwo(seed);
  lunch(game, 1);
  expect(story(game).lineSince).toBe(2);
  return game;
}
const times = (game: Game) => game.guests.list.map(({ arrivesAt, look }) => [arrivesAt, look]);
const gaps = (game: Game) => game.guests.list.slice(1).map(({ arrivesAt }, i) => arrivesAt - game.guests.list[i].arrivesAt);
const openedAt = (game: Game) => game.day.closesAt! - 4 * 60;

describe("beginning", () => {
  it("has not been asked in a new game, which plays as before", () => {
    const game = gameInShop(5);
    expect(story(game)).toEqual({
      joined: null,
      shopName: "Old Lane Hotpot",
      chapter: 1,
      lineSince: null,
      welcome: "asItIs",
      shifts: [],
      pages: [],
      read: [],
      mayChoose: false,
      firstLunch: null,
    });
    lunch(game);
    night(game);
    open(game);
    expect(game.guests.list).toEqual(drawVisits(5, 2, openedAt(game), game.day.closesAt!));
    serveUntilClosed(game);
    expect(story(game)).toMatchObject({ joined: null, chapter: 1, shifts: [], pages: [] });
  });

  it.each([
    ["  Two Pots  ", "Two Pots"],
    ["", "Old Lane Hotpot"],
    ["   ", "Old Lane Hotpot"],
    ["x".repeat(24), "x".repeat(24)],
    [`  ${"🍲".repeat(24)}  `, "🍲".repeat(24)],
  ])("names the shop %j", (shopName, name) => {
    const game = gameInShop();
    must(game, { type: "beginStory", shopName });
    expect(story(game)).toMatchObject({ joined: true, shopName: name, chapter: 1, pages: [] });
    expect(story(reload(game)).shopName).toBe(name);
  });

  it("refuses a name that is too long, and a second beginning", () => {
    const game = gameInShop();
    refused(game, { type: "beginStory", shopName: "x".repeat(25) }, "badAmount");
    must(game, { type: "beginStory", shopName: "Two Pots" });
    refused(game, { type: "beginStory", shopName: "Another" }, "notNow");
    refused(game, { type: "declineStory" }, "notNow");
  });

  it("can be declined, and begun all the same later", () => {
    const game = gameInShop();
    must(game, { type: "declineStory" });
    refused(game, { type: "declineStory" }, "notNow");
    lunch(game);
    night(game);
    open(game);
    expect(game.guests.list).toEqual(drawVisits(1, 2, openedAt(game), game.day.closesAt!));
    serveUntilClosed(game);
    expect(story(game)).toMatchObject({ joined: false, chapter: 1, shifts: [], pages: [], lineSince: null });
    must(game, { type: "beginStory", shopName: "" });
    expect(story(game)).toMatchObject({ joined: true, chapter: 2, pages: ["founding"] });
  });

  it("can be begun or put off while the shopkeeper is at work", () => {
    for (const command of [{ type: "beginStory", shopName: "" }, { type: "declineStory" }] as const) {
      const game = gameInShop();
      openAt(game, "book");
      must(game, { type: "study" });
      must(game, command);
    }
    const game = chapterTwo();
    night(game);
    openAt(game, "book");
    must(game, { type: "study" });
    must(game, { type: "readPage", page: "founding" });
  });

  it("starts an older game in chapter 2 once its practice lunch is behind it", () => {
    const older = (game: Game) => {
      const data = copyOf(game);
      delete data.story;
      const loaded = loadGame(data, scenes)!;
      expect(story(loaded).joined).toBeNull();
      must(loaded, { type: "beginStory", shopName: "" });
      return story(loaded);
    };
    const game = gameInShop();
    expect(older(game)).toMatchObject({ chapter: 1, pages: [] });
    open(game);
    expect(older(game)).toMatchObject({ chapter: 1, pages: [] });
    serveUntilClosed(game);
    // The same evening, though the day still counts as practice.
    expect([game.day.practice, older(game)]).toMatchObject([true, { chapter: 2, pages: ["founding"] }]);
    night(game);
    expect(older(game)).toMatchObject({ chapter: 2, pages: ["founding"], shifts: [] });
  });

  it("opens the day 3 save of the first version, and records the lunch it was in", () => {
    const game = loadGame(structuredClone(fixture.data))!;
    expect(story(game)).toMatchObject({ joined: null, shifts: [] });
    must(game, { type: "beginStory", shopName: "" });
    expect(story(game)).toMatchObject({ chapter: 2, pages: ["founding"] });
    const { closesAt, list } = { closesAt: game.day.closesAt!, list: game.guests.list };
    until(game, () => !game.day.inService);
    expect(story(game).shifts).toMatchObject([{ day: 3, minutes: closesAt - (list[0].arrivesAt - 5) }]);
  });
});

describe("a lunch is recorded", () => {
  it("at closing time", () => {
    const game = joined();
    open(game);
    serveUntilClosed(game, 1);
    expect(story(game).shifts).toEqual([
      { day: 1, minutes: 120, welcome: "asItIs", came: 3, paid: 1, lost: { notAsked: 2 }, longestWait: 0, soldCents: 700, teaCents: 0, cups: 0, stayedForTea: 0 },
    ]);
  });

  it("when closed early, once the last guest has gone, counting to when the door was shut", () => {
    const game = joined();
    open(game);
    const opened = game.clock.now;
    until(game, () => game.guests.toAsk(game.clock.now) !== undefined);
    game.guests.takeOrder(game.guests.toAsk(game.clock.now)!, "garden", game.clock.now);
    openAt(game, "sign");
    must(game, { type: "closeShop" });
    const shut = game.clock.now;
    expect([game.day.phase, story(game).shifts]).toEqual(["closing", []]);
    serveUntilClosed(game);
    expect(game.clock.now).toBeGreaterThan(shut + 10);
    expect(story(game).shifts).toMatchObject([{ minutes: shut - opened, came: 1, paid: 1 }]);
  });

  it("when closed early and reloaded before the last guest has gone", () => {
    const game = joined();
    open(game, 2);
    until(game, () => game.guests.toAsk(game.clock.now) !== undefined);
    const first = game.guests.toAsk(game.clock.now)!;
    game.guests.takeOrder(first, first.wants, game.clock.now);
    openAt(game, "sign");
    must(game, { type: "closeShop" });
    expect(game.day.phase).toBe("closing");
    const again = reload(game);
    for (const each of [game, again]) until(each, () => !each.day.inService);
    expect(story(game).shifts).toHaveLength(1);
    expect(story(again).shifts).toEqual(story(game).shifts);
  });

  it("when closed early with nobody there", () => {
    const game = joined();
    open(game);
    openAt(game, "sign");
    must(game, { type: "closeShop" });
    expect(story(game).shifts).toMatchObject([{ minutes: game.clock.now - (game.day.closesAt! - 120), came: 0 }]);
  });

  it("after a reload in its first minutes, when closed before anybody came", () => {
    const game = joined();
    open(game);
    const opened = game.clock.now;
    until(game, () => game.clock.now === opened + 2);
    const again = reload(game);
    again.shopkeeper.enter(scenes.shop, scenes.shop.spawn);
    openAt(again, "sign");
    must(again, { type: "closeShop" });
    expect(story(again).shifts).toMatchObject([{ minutes: again.clock.now - opened, came: 0 }]);
  });

  it("when the next morning is started over it", () => {
    const game = joined();
    open(game);
    const opened = game.clock.now;
    until(game, () => game.clock.now >= opened + 10);
    refused(game, { type: "sleep" }, "notNow");
    must(game, { type: "startNextMorning" });
    expect(story(game).shifts).toMatchObject([{ day: 1, minutes: 10, came: 1, lost: { closed: 1 } }]);
    expect(game.guests.list).toEqual([]);
  });

  it("when the next morning is started over a later one, counting only its own hours", () => {
    const game = joined();
    lunch(game, 0);
    night(game);
    open(game);
    const opened = game.clock.now;
    until(game, () => game.clock.now >= opened + 10);
    must(game, { type: "startNextMorning" });
    expect(story(game).shifts.at(-1)).toMatchObject({ day: 2, minutes: 10 });
  });

  it("when it is still open at 7 AM, under the day it opened", () => {
    const game = joined();
    until(game, () => game.clock.minuteOfDay >= 21 * 60 + 30);
    open(game);
    until(game, () => game.guests.toAsk(game.clock.now) !== undefined);
    game.guests.takeOrder(game.guests.toAsk(game.clock.now)!, "garden", game.clock.now);
    until(game, () => game.guests.atTable(game.clock.now) !== undefined);
    until(game, () => guestState(game.guests.atTable(game.clock.now)!, game.clock.now) === "seated");
    game.guests.serve(game.guests.atTable(game.clock.now)!, game.clock.now);
    // Nobody takes their money all night.
    until(game, () => game.day.phase === "morning");
    expect(game.clock.day).toBe(2);
    expect(story(game).shifts).toMatchObject([{ day: 1, minutes: 120, came: 3, paid: 0, lost: { closed: 1, notAsked: 2 } }]);
  });

  it("not on a day without one, or a day at the café", () => {
    const game = joined();
    night(game);
    game.cashbook.record({ id: "spent", at: game.clock.now, reason: "order", cents: -4000 });
    openAt(game, "sign");
    must(game, { type: "helpNextDoor" });
    night(game);
    must(game, { type: "startNextMorning" });
    expect(story(game).shifts).toEqual([]);
  });

  it("once, when the game is reloaded just before or just after it ends", () => {
    const game = joined();
    open(game);
    serveUntilClosed(game, 1);
    night(game);
    open(game);
    until(game, () => game.clock.now === game.day.closesAt! - 1);
    const before = reload(game);
    expect(story(before).shifts).toHaveLength(1);
    until(game, () => !game.day.inService);
    until(before, () => !before.day.inService);
    expect(story(before).shifts).toEqual(story(game).shifts);
    expect(story(game).shifts.map(({ day }) => day)).toEqual([1, 2]);
    const after = reload(game);
    night(after);
    expect(story(after).shifts).toEqual(story(game).shifts);
  });
});

describe("chapter 1", () => {
  it("goes on until somebody pays", () => {
    const game = joined();
    lunch(game, 0);
    night(game);
    expect(story(game)).toMatchObject({ chapter: 1, pages: [] });
    open(game);
    expect(game.guests.list).toEqual(drawVisits(1, 2, openedAt(game), game.day.closesAt!));
  });

  it("ends with that lunch, and chapter 2 begins the next morning", () => {
    const game = joined();
    lunch(game, 1);
    expect(story(game)).toMatchObject({ chapter: 1, pages: ["founding"] });
    expect(story(reload(game))).toMatchObject({ chapter: 1, pages: ["founding"] });
    night(game);
    expect(story(game)).toMatchObject({ chapter: 2, pages: ["founding"] });
  });

  it("is over even when the page was read the same evening", () => {
    const game = joined();
    lunch(game);
    must(game, { type: "readPage", page: "founding" });
    night(game);
    expect(story(game)).toMatchObject({ chapter: 2, pages: [], read: ["founding"] });
  });
});

describe("chapter 2", () => {
  it("brings guests closer together, the same ones for the same seed", () => {
    const all: number[] = [];
    for (let seed = 1; seed <= 6; seed++) {
      const game = chapterTwo(seed);
      const twin = reload(game);
      open(game);
      open(twin);
      expect(twin.guests.list).toEqual(game.guests.list);
      all.push(...gaps(game));
    }
    expect([Math.min(...all), Math.max(...all)]).toEqual([BUSY_GAP.least, BUSY_GAP.most]);
  });

  it("leaves the practice day as it was", () => {
    const game = gameInShop();
    open(game);
    const usual = game.guests.list;
    const begun = joined();
    open(begun);
    expect(begun.guests.list).toEqual(usual);
  });

  it("decides on the line after the first lunch in which somebody left unserved", () => {
    const game = chapterTwo();
    lunch(game, 1);
    expect(story(game)).toMatchObject({ lineSince: 2, chapter: 2 });
  });

  it("decides on the line after its second lunch in any case", () => {
    const game = chapterTwo();
    lunch(game);
    expect(story(game).shifts.at(-1)!.lost).toEqual({});
    expect(story(game).lineSince).toBeNull();
    night(game);
    lunch(game);
    expect(story(game).lineSince).toBe(3);
  });

  it("lets the welcome be chosen at the sign from then on, when no lunch is running", () => {
    const early = chapterTwo();
    openAt(early, "sign");
    expect(story(early).mayChoose).toBe(false);
    refused(early, { type: "chooseWelcome", welcome: "tea" }, "notNow");

    const game = lineFormed();
    expect(story(game).mayChoose).toBe(true);
    must(game, { type: "closePanel" });
    refused(game, { type: "chooseWelcome", welcome: "tea" }, "notNow");
    openAt(game, "sign");
    refused(game, { type: "chooseWelcome", welcome: "wine" as "tea" }, "notFound");
    must(game, { type: "chooseWelcome", welcome: "tea" });
    expect(story(game).welcome).toBe("tea");
    night(game);
    openAt(game, "sign");
    must(game, { type: "chooseWelcome", welcome: "smallMenu" });
    open(game);
    expect(story(game).mayChoose).toBe(false);
    refused(game, { type: "chooseWelcome", welcome: "asItIs" }, "notNow");
    openAt(game, "sign");
    must(game, { type: "closeShop" });
    serveUntilClosed(game);
    expect(story(game).shifts.at(-1)!.welcome).toBe("smallMenu");
  });

  it("changes only what is wanted with a smaller menu, and nothing yet with tea", () => {
    const small: string[] = [];
    for (let seed = 1; seed <= 6; seed++) {
      const base = lineFormed(seed);
      night(base);
      const [asItIs, tea, smallMenu] = (["asItIs", "tea", "smallMenu"] as const).map((welcome) => {
        const game = reload(base);
        game.shopkeeper.enter(scenes.shop, scenes.shop.spawn);
        openAt(game, "sign");
        must(game, { type: "chooseWelcome", welcome });
        open(game);
        return game;
      });
      expect(tea.guests.list).toEqual(asItIs.guests.list);
      expect(times(smallMenu)).toEqual(times(asItIs));
      small.push(...smallMenu.guests.list.map(({ wants }) => wants));
    }
    expect(new Set(small)).toEqual(new Set(["garden", "mushroom"]));
    expect(small.filter((pot) => pot === "mushroom").length / small.length).toBeCloseTo(4 / 7, 1);
  });

  it("ends after two lunches that began once the line was there, chosen or not", () => {
    const game = lineFormed();
    night(game);
    lunch(game);
    expect(story(game)).toMatchObject({ chapter: 2, pages: ["founding"], welcome: "asItIs" });
    night(game);
    // A day without a lunch does not count.
    night(game);
    lunch(game);
    expect(story(game)).toMatchObject({ chapter: 3, pages: ["founding", "waiting"], lineSince: 2 });
    night(game);
    open(game);
    for (const gap of gaps(game)) expect(gap).toBeLessThanOrEqual(BUSY_GAP.most);
    serveUntilClosed(game);
    expect(story(game).pages).toEqual(["founding", "waiting"]);
    openAt(game, "sign");
    must(game, { type: "chooseWelcome", welcome: "tea" });
    expect(story(reload(game))).toEqual(story(game));
  });
});

describe("the story by itself", () => {
  it("keeps one record for a day", () => {
    const told = new Story();
    told.begin("", 1, false);
    for (let i = 0; i < 2; i++) told.lunchEnded(1, [], 700, 800, true);
    expect(told.shifts).toHaveLength(1);
  });

  it("never brings the busy gap to a practice day", () => {
    const told = new Story();
    told.begin("", 1, true);
    expect([told.visitRules(true), told.visitRules(false)]).toEqual([{}, { gap: BUSY_GAP, wanted: undefined }]);
  });
});

it("moves a page from those to be read to those read", () => {
  const game = gameInShop();
  refused(game, { type: "readPage", page: "founding" }, "notFound");
  must(game, { type: "beginStory", shopName: "" });
  lunch(game);
  refused(game, { type: "readPage", page: "waiting" }, "notFound");
  must(game, { type: "readPage", page: "founding" });
  expect(story(game)).toMatchObject({ pages: [], read: ["founding"] });
  refused(game, { type: "readPage", page: "founding" }, "notFound");
});

describe("damaged story data", () => {
  const sound = () => {
    const game = lineFormed();
    night(game);
    return copyOf(game);
  };
  const data = sound();
  const [shift] = data.story.shifts;

  it("is not what a sound save holds", () => expect(loadGame(data, scenes)).not.toBeNull());

  it.each<[string, unknown]>([
    ["null", { story: null }],
    ["not an object", { story: 3 }],
    ["empty", { story: {} }],
  ])("refuses a story that is %s", (_, changed) => {
    expect(loadGame({ ...data, ...(changed as object) }, scenes)).toBeNull();
  });

  it.each<[string, object]>([
    ["joined", { joined: "yes" }],
    ["an empty name", { shopName: "" }],
    ["a long name", { shopName: "x".repeat(25) }],
    ["a name that is no text", { shopName: ["a"] }],
    ["chapter 4", { chapter: 4 }],
    ["a line that began half way through a day", { lineSince: 1.5 }],
    ["a time that is no number", { openedAt: "noon" }],
    ["no time of shutting", { shutAt: undefined }],
    ["an unknown welcome", { welcome: "wine" }],
    ["shifts that are no list", { shifts: {} }],
    ["an unknown page", { pages: ["founding", "waiting room"] }],
    ["a page both read and not", { pages: ["founding"], read: ["founding"] }],
    ["a day recorded twice", { shifts: [shift, shift] }],
    ["more who paid than came", { shifts: [{ ...shift, paid: shift.came + 1 }] }],
    ["a minus in a shift", { shifts: [{ ...shift, soldCents: -1 }] }],
    ["an unknown welcome in a shift", { shifts: [{ ...shift, welcome: "wine" }] }],
    ["an unknown way to lose a guest", { shifts: [{ ...shift, lost: { bored: 1 } }] }],
    ["no losses in a shift", { shifts: [{ ...shift, lost: null }] }],
    ["losses that are a number", { shifts: [{ ...shift, lost: 5 }] }],
    ["a wait that is no number", { shifts: [{ ...shift, longestWait: "long" }] }],
    ["a game that has not joined but has shifts", { joined: null }],
    ["chapter 1 with a line", { chapter: 1 }],
    ["chapter 2 without its start", { secondSince: null }],
    ["chapter 2 without the founding page", { pages: [] }],
    ["chapter 3 without the waiting page", { chapter: 3 }],
    ["chapter 3 with no line", { chapter: 3, pages: ["founding", "waiting"], lineSince: null }],
    ["the waiting page before chapter 3", { pages: ["founding", "waiting"] }],
    ["a welcome chosen before the line", { lineSince: null, welcome: "tea" }],
  ])("refuses %s", (_, changed) => {
    expect(loadGame({ ...data, story: { ...data.story, ...changed } }, scenes)).toBeNull();
  });
});

describe("the lunch that ended chapter 1", () => {
  /** The same before and after a reload. */
  const first = (game: Game) => {
    expect(story(reload(game)).firstLunch).toBe(story(game).firstLunch);
    return story(game).firstLunch;
  };

  it("is that of day 1 for a new game that serves then", () => {
    const game = joined();
    expect(first(game)).toBeNull();
    lunch(game);
    expect(first(game)).toBe(1);
    night(game);
    lunch(game);
    expect(first(game)).toBe(1);
  });

  it("is that of day 2 for a new game that skips day 1", () => {
    const game = joined();
    night(game);
    lunch(game);
    expect(first(game)).toBe(2);
    night(game);
    lunch(game);
    expect(first(game)).toBe(2);
  });

  it("is the first in which somebody paid", () => {
    const game = joined();
    lunch(game, 0);
    expect(first(game)).toBeNull();
    night(game);
    lunch(game);
    expect(first(game)).toBe(2);
  });

  it.each([
    ["on its practice evening", false],
    ["on a later day", true],
  ])("is not on record for an older game that joins %s", (_, later) => {
    const game = gameInShop();
    lunch(game);
    if (later) night(game);
    must(game, { type: "beginStory", shopName: "" });
    expect(first(game)).toBeNull();
    night(game);
    lunch(game);
    expect(story(game).shifts.some((shift) => shift.paid > 0)).toBe(true);
    expect(first(game)).toBeNull();
  });
});
