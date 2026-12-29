import { describe, expect, it } from "vitest";
import type { Command } from "../game/core/commands";
import { Game } from "../game/core/game";
import { openAt } from "../game/core/game.fake";
import { loadGame, saveGame } from "../game/core/save";
import type { ObjectId } from "../game/types";
import { guestState } from "../game/service/guests";
import fixture from "./day3.fixture.json";
import { goneOn, makeKeeper } from "./keeper";
import { takeLock } from "./lock";
import { fakeLocks } from "./lock.fake";
import { SAVE_NAME, type SaveRecord } from "./open";
import { fakeStore } from "./store.fake";

/** One browser: its storage, its locks and its clock, shared by every tab. */
function browser() {
  const store = fakeStore();
  const locks = fakeLocks();
  const clock = { now: 1_000_000 };
  let seeds = 100;
  const keeper = () =>
    makeKeeper({ store, lock: () => takeLock(locks, 5, 2), now: () => clock.now, seed: () => ++seeds });
  const saved = () => store.records.get(SAVE_NAME) as SaveRecord | undefined;
  return { store, clock, keeper, saved };
}

/** Lets a write that nobody waits for finish. */
const settle = () => new Promise((resolve) => setTimeout(resolve));

/** Day 3 at noon: a guest who wants to pay, a pot on the fire, a tray in hand, mid-walk. */
const dayThree = () => loadGame(structuredClone(fixture.data))!;

const must = (game: Game, command: Command) => expect(game.dispatch(command)).toEqual({ ok: true });
const tickUntil = (game: Game, done: () => boolean) => {
  for (let i = 0; i < 5000 && !done(); i++) game.tick(0.1);
  expect(done()).toBe(true);
};
const goTo = (game: Game, id: ObjectId) => {
  must(game, { type: "approach", id });
  tickUntil(game, () => game.shopkeeper.site?.id === id);
};

/** Saves `game`, closes the tab and opens the game again. */
async function reload(here: ReturnType<typeof browser>, game: Game) {
  const tab = here.keeper();
  await tab.open();
  expect(await tab.keep(game)).toBe(true);
  tab.close();
  const next = here.keeper();
  const opened = await next.open();
  next.close();
  expect(opened.problem).toBeNull();
  return opened.game;
}

/** That the reloaded game is the same moment, and goes on the same way. */
function expectSame(again: Game, game: Game) {
  expect(again.snapshot()).toEqual(game.snapshot());
  const twin = loadGame(structuredClone(saveGame(game)))!;
  for (const each of [again, twin]) {
    for (let i = 0; i < 100; i++) each.tick(0.5);
  }
  expect(again.snapshot()).toEqual(twin.snapshot());
}

describe("opening", () => {
  it("starts a new game, with its own seed, on a first visit", async () => {
    const here = browser();
    const first = await here.keeper().open();
    expect(first).toMatchObject({ awayMs: null, problem: null });
    expect(first.game.snapshot()).toEqual(new Game().snapshot());
    expect(first.game.seed).toBe(101);
  });

  it("writes a new game down at once, so that it comes back after the shortest visit", async () => {
    const here = browser();
    const tab = here.keeper();
    await tab.open();
    await settle();
    tab.close();
    const again = await here.keeper().open();
    expect(again).toMatchObject({ awayMs: 0, problem: null });
    expect(again.game.seed).toBe(101);
  });

  it("brings back the saved moment, and says how long it has been", async () => {
    const here = browser();
    const tab = here.keeper();
    const { game } = await tab.open();
    game.tick(3);
    await tab.keep(game);
    tab.close();
    here.clock.now += 90_000;
    const opened = await here.keeper().open();
    expect(opened).toMatchObject({ awayMs: 90_000, problem: null });
    expect(opened.game.snapshot()).toEqual(game.snapshot());
    expect(opened.game.seed).toBe(game.seed);
  });

  it("counts no time away when the computer's clock was set back", async () => {
    const here = browser();
    const tab = here.keeper();
    await tab.open();
    await tab.keep(new Game());
    tab.close();
    here.clock.now -= 3_600_000;
    expect((await here.keeper().open()).awayMs).toBe(0);
  });

  it("still loads a save made by the first version of saving", async () => {
    const here = browser();
    here.store.records.set(SAVE_NAME, structuredClone(fixture));
    const { game, problem } = await here.keeper().open();
    expect(problem).toBeNull();
    expect(game.snapshot()).toMatchObject({
      day: 3,
      minuteOfDay: 719,
      cashCents: 2250,
      scene: "shop",
      shop: { phase: "open" },
      stove: { pots: [{ potId: "mushroom", state: "heating" }] },
      report: { receivedGrams: 11500, usedGrams: 6575, binnedGrams: 50, earnedCents: 4100 },
    });
    expect(game.shopkeeper.trays).toHaveLength(1);
  });
});

describe("a reload", () => {
  it("loses, doubles and pays nothing while walking, carrying and cooking", async () => {
    const here = browser();
    // Mid-walk, a tray in hand, a pot on the fire, a guest who wants to pay.
    let game = dayThree();
    let again = await reload(here, game);
    expect(again.shopkeeper.actor.route).not.toHaveLength(0);
    expectSame(again, game);

    game = await reload(here, game);
    goTo(game, "table");
    must(game, { type: "interact" }); // takes payment
    expect(game.snapshot().cashCents).toBe(3850);
    again = await reload(here, game);
    expect(again.snapshot().cashCents).toBe(3850);
    expect(again.dispatch({ type: "interact" })).not.toEqual({ ok: true });
    expect(again.cashbook.entries).toEqual(game.cashbook.entries);
    expectSame(again, game);
  });

  it("finds a guest still eating, and takes their money once", async () => {
    const here = browser();
    const game = dayThree();
    goTo(game, "table");
    must(game, { type: "interact" }); // takes payment from the first
    goTo(game, "stove");
    must(game, { type: "interact" }); // the tray in hand goes on the second burner
    goTo(game, "table");
    must(game, { type: "interact" }); // clears the first one's bowls
    goTo(game, "stove");
    tickUntil(game, () => game.snapshot().stove.pots[0].state !== "heating");
    must(game, { type: "interact" }); // lifts the pot
    goTo(game, "table");
    const atTable = () => game.guests.atTable(game.clock.now)!;
    tickUntil(game, () => guestState(atTable(), game.clock.now) === "seated");
    must(game, { type: "interact" }); // serves
    const again = await reload(here, game);
    expect(again.snapshot().guests[0].state).toBe("eating");
    expectSame(again, game);

    goTo(again, "table");
    tickUntil(again, () => guestState(again.guests.atTable(again.clock.now)!, again.clock.now) === "done");
    must(again, { type: "interact" });
    const paid = await reload(here, again);
    expect(paid.cashbook.entries.filter(({ reason }) => reason === "sale").map(({ id }) => id)).toEqual(
      again.cashbook.entries.filter(({ reason }) => reason === "sale").map(({ id }) => id),
    );
    expect(paid.snapshot().cashCents).toBe(again.snapshot().cashCents);
    expect(paid.snapshot().result).toEqual(again.snapshot().result);
  });

  it("goes on with work under way", async () => {
    const game = new Game();
    goTo(game, "entry");
    must(game, { type: "interact" });
    must(game, { type: "arrive" });
    openAt(game, "orders");
    must(game, { type: "study" });
    game.tick(2);
    const again = await reload(browser(), game);
    expect(again.work).toEqual(game.work);
    expect(again.work).not.toBeNull();
    must(game, { type: "closePanel" });
    expectSame(again, game);
  });

  it("shuts the sheet that was open, and the fridge door", async () => {
    const game = dayThree();
    openAt(game, "fridge");
    expect(game.snapshot()).toMatchObject({ panel: "fridge", fridge: { doorOpen: true } });
    const again = await reload(browser(), game);
    expect(again.snapshot()).toMatchObject({ panel: null, fridge: { doorOpen: false } });
  });
});

describe("writing", () => {
  it("keeps the moment it was asked for, however late it is written", async () => {
    const here = browser();
    const tab = here.keeper();
    await tab.open();
    const game = new Game();
    const written = tab.keep(game);
    goTo(game, "entry");
    await written;
    expect(here.saved()!.data.clock.now).toBe(420);
    expect(here.saved()!.data.shopkeeper.actor).toEqual(new Game().shopkeeper.actor);
  });

  it("writes only the newest of many saves", async () => {
    const here = browser();
    const tab = here.keeper();
    await tab.open();
    const written: number[] = [];
    const write = here.store.write;
    here.store.write = async (name, record) => {
      written.push((record as SaveRecord).data.traysMade);
      await write(name, record);
    };
    const game = new Game();
    await Promise.all(
      [1, 2, 3, 4, 5].map((n) => {
        game.traysMade = n;
        return tab.keep(game);
      }),
    );
    expect(written).toEqual([5]);
    expect(here.saved()!.data.traysMade).toBe(5);
  });

  it("still writes what was asked for before the tab let go", async () => {
    const here = browser();
    const tab = here.keeper();
    await tab.open();
    const written = tab.keep(dayThree());
    tab.close();
    tab.close();
    expect(await tab.keep(new Game())).toBe(false);
    expect(await written).toBe(true);
    expect((await here.keeper().open()).game.clock.day).toBe(3);
  });
});

describe("a save that cannot be read", () => {
  it.each<[string, unknown]>([
    ["from another version", { savedAt: 5, data: { ...fixture.data, version: 2 } }],
    ["broken", { savedAt: 5, data: { ...fixture.data, kitchen: null } }],
    ["no record at all", "nonsense"],
    ["nothing", null],
  ])("is put aside when it is %s, and a new game starts", async (_, record) => {
    const here = browser();
    here.store.records.set(SAVE_NAME, record);
    const tab = here.keeper();
    const opened = await tab.open();
    expect(opened).toMatchObject({ awayMs: null, problem: "unreadable" });
    expect(opened.game.clock.day).toBe(1);
    expect(await tab.keep(opened.game)).toBe(true);
    expect(here.saved()!.data).toEqual(saveGame(opened.game));
    expect([...here.store.records.keys()]).toEqual([`unreadable-${here.clock.now}`, SAVE_NAME]);
    expect(here.store.records.get(`unreadable-${here.clock.now}`)).toEqual(record);
  });

  it("is left where it is when there is no room to put it aside", async () => {
    const here = browser();
    here.store.records.set(SAVE_NAME, "nonsense");
    here.store.full = true;
    const tab = here.keeper();
    const opened = await tab.open();
    expect(opened.problem).toBe("unavailable");
    here.store.full = false;
    expect(await tab.keep(opened.game)).toBe(false);
    expect(here.saved()).toBe("nonsense");
  });
});

describe("storage that fails", () => {
  it("runs a new game when the browser refuses it, and writes nothing later", async () => {
    const here = browser();
    here.store.records.set(SAVE_NAME, structuredClone(fixture));
    here.store.refused = true;
    const tab = here.keeper();
    const opened = await tab.open();
    expect(opened).toMatchObject({ awayMs: null, problem: "unavailable" });
    // It could not be read, so it must not be written over if storage comes back.
    here.store.refused = false;
    expect(await tab.keep(opened.game)).toBe(false);
    await tab.startOver();
    expect(here.saved()).toEqual(fixture);
  });

  it("says so while it is full, and saves again once there is room", async () => {
    const here = browser();
    const tab = here.keeper();
    const { game } = await tab.open();
    here.store.full = true;
    expect(await tab.keep(game)).toBe(false);
    here.store.full = false;
    expect(await tab.keep(game)).toBe(true);
  });
});

describe("a second tab", () => {
  it("shows the saved game, and never writes or forgets it", async () => {
    const here = browser();
    const first = here.keeper();
    await first.open();
    await first.keep(dayThree());
    const second = here.keeper();
    const opened = await second.open();
    expect(opened).toMatchObject({ awayMs: null, problem: "openElsewhere" });
    expect(opened.game.clock.day).toBe(3);
    expect(await second.keep(new Game())).toBe(false);
    await second.startOver();
    second.close();
    expect(here.saved()!.data.clock).toEqual(fixture.data.clock);

    // Once the first is closed, trying again works.
    first.close();
    const again = here.keeper();
    expect((await again.open()).problem).toBeNull();
    expect(await again.keep(new Game())).toBe(true);
  });

  it("is not seen when one page opens the save twice, as Strict Mode does", async () => {
    const here = browser();
    const first = here.keeper();
    const firstOpen = first.open();
    first.close();
    const second = here.keeper();
    const [, opened] = await Promise.all([firstOpen, second.open()]);
    expect(opened.problem).toBeNull();
    expect(await second.keep(opened.game)).toBe(true);
    expect(await first.keep(new Game())).toBe(false);
  });
});

describe("starting over", () => {
  it("forgets the save, also one being written, and writes no more", async () => {
    const here = browser();
    const tab = here.keeper();
    await tab.open();
    await tab.keep(dayThree());
    const late = tab.keep(dayThree());
    await tab.startOver();
    await late;
    expect(await tab.keep(dayThree())).toBe(false);
    expect(here.saved()).toBeUndefined();
    tab.close();
    const fresh = await here.keeper().open();
    expect(fresh).toMatchObject({ awayMs: null, problem: null });
    expect(fresh.game.clock.day).toBe(1);
  });
});

describe("goneOn", () => {
  it("forgets the time away and a lost save, but not that nothing can be saved", () => {
    const done = { awayMs: null, problem: null };
    expect(goneOn({ awayMs: 5000, problem: null })).toEqual(done);
    expect(goneOn({ awayMs: null, problem: "unreadable" })).toEqual(done);
    expect(goneOn({ awayMs: 5000, problem: "unavailable" })).toEqual({ ...done, problem: "unavailable" });
  });
});
