import type { Application, Container } from "pixi.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Command } from "../core/commands";
import { Game } from "../core/game";
import { gameInShop, openAt } from "../core/game.fake";
import { loadGame, saveGame } from "../core/save";
import type { GameSnapshot, GuestView } from "../core/snapshot";
import type { Keeper, Opened, Visit } from "../../save/keeper";
import { guestPlaces } from "../content/scenes";
import { guestState } from "../service/guests";
import type { ObjectId, Point } from "../types";
import { cellCenter } from "../world/grid";
import { lightAt } from "./light";
import { crateHasBoxes, guestStands, mountGame, pauseSwitch, publisher, tableState } from "./mount";
import { project } from "./projection";

// Everything but the drawing to a screen is real: the game, the art's layout, the
// camera and the input. Only Pixi's Application and the image loading are faked.
const apps = vi.hoisted(() => [] as FakeApp[]);
/** Takes the sky the backdrop is painted in. */
const paintSky = vi.hoisted(() => vi.fn<(sky: readonly string[]) => void>());

vi.mock("pixi.js", async (load) => {
  const pixi = await load<typeof import("pixi.js")>();
  class Ticker {
    deltaMS = 1000 / 60;
    started = true;
    steps = new Set<() => void>();
    add(step: () => void) {
      this.steps.add(step);
    }
    remove(step: () => void) {
      this.steps.delete(step);
    }
    start() {
      this.started = true;
    }
    stop() {
      this.started = false;
    }
  }
  class Application {
    stage = new pixi.Container();
    screen = { width: 1280, height: 720 };
    ticker = new Ticker();
    canvas = Object.assign(new EventTarget(), {
      style: {},
      setPointerCapture: () => {},
      hasPointerCapture: () => false,
      releasePointerCapture: () => {},
      getBoundingClientRect: () => ({ left: 0, top: 0, ...this.screen }),
    });
    resized = new Set<() => void>();
    renderer = {
      on: (_: string, run: () => void) => this.resized.add(run),
      off: (_: string, run: () => void) => this.resized.delete(run),
    };
    constructor() {
      apps.push(this as unknown as FakeApp);
    }
    async init() {}
    resize() {}
    destroy() {}
  }
  return { ...pixi, Application };
});

vi.mock("./art", async (load) => {
  const art = await load<typeof import("./art")>();
  const { loadFakeArt } = await import("./art.fake");
  return { ...art, loadArt: async () => loadFakeArt(), addBackdrop: () => paintSky };
});

type FakeApp = {
  stage: Application["stage"];
  screen: { width: number; height: number };
  ticker: { started: boolean; steps: Set<() => void> };
  canvas: EventTarget;
  resized: Set<() => void>;
};

/** Just enough of a page for `mountGame` to watch. */
let page: EventTarget & { hidden: boolean };
let view: EventTarget;

beforeEach(() => {
  page = Object.assign(new EventTarget(), { hidden: false });
  view = Object.assign(new EventTarget(), {
    devicePixelRatio: 1,
    matchMedia: () => ({ matches: false }),
  });
  vi.stubGlobal("document", page);
  vi.stubGlobal("window", view);
  vi.stubGlobal("Element", class {});
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  apps.length = 0;
  paintSky.mockClear();
});

const NEW_VISIT: Visit = { awayMs: null, problem: null };

/** A keeper that opens this, and says of each save what `kept` says. */
const keeperOf = (opened: Partial<Opened> = {}, kept = () => true) => ({
  open: vi.fn<Keeper["open"]>(async () => ({ game: new Game(), ...NEW_VISIT, ...opened })),
  keep: vi.fn<Keeper["keep"]>(async () => kept()),
  startOver: vi.fn<Keeper["startOver"]>(async () => {}),
  close: vi.fn<Keeper["close"]>(),
});

const event = (type: string, fields: object = {}) =>
  Object.assign(new Event(type, { cancelable: true }), fields);

const tabHidden = (hidden: boolean) => {
  page.hidden = hidden;
  page.dispatchEvent(new Event("visibilitychange"));
};

describe("publisher", () => {
  const watched = () => {
    const game = new Game();
    const onUi = vi.fn<(game: GameSnapshot) => void>();
    const publish = publisher(game, onUi);
    publish();
    return { game, onUi, publish };
  };

  it("passes on the new game, then nothing until it changes", () => {
    const { game, onUi, publish } = watched();
    publish();
    game.tick(0.1);
    publish();
    expect(onUi.mock.calls).toEqual([[game.snapshot()]]);
  });

  it("passes on a command's change on the next call", () => {
    const { game, onUi, publish } = watched();
    game.dispatch({ type: "walk", goal: { x: 8, y: 7 } });
    publish();
    expect(onUi).toHaveBeenCalledTimes(2);
  });

  it("passes on each game minute, once", () => {
    const { game, onUi, publish } = watched();
    // Just over a second, which is two game minutes.
    for (let i = 0; i < 61; i++) {
      game.tick(1 / 60);
      publish();
    }
    expect(onUi.mock.calls.map(([snapshot]) => snapshot.now)).toEqual([420, 421, 422]);
  });

  it("says nothing of a refused command", () => {
    const { game, onUi, publish } = watched();
    expect(game.dispatch({ type: "interact" }).ok).toBe(false);
    publish();
    expect(onUi).toHaveBeenCalledTimes(1);
  });
});

describe("the boxes by the door", () => {
  const must = (game: Game, command: Command) =>
    expect(game.dispatch(command)).toEqual({ ok: true });
  const lotId = "order-1/harbour-mushrooms-500g";

  /** One order of 500 g on its way, and the desk open. */
  function ordered(): Game {
    const game = gameInShop();
    openAt(game, "orders");
    must(game, {
      type: "placeOrder",
      supplierId: "harbour",
      basket: { "harbour-mushrooms-500g": 1 },
    });
    return game;
  }

  it("are not there in a new game, nor while an order is on its way", () => {
    expect(crateHasBoxes(new Game())).toBe(false);
    expect(crateHasBoxes(ordered())).toBe(false);
  });

  it("come the minute a delivery does, wherever the player is", () => {
    const game = ordered();
    must(game, { type: "closePanel" });
    game.shopkeeper.enter(new Game().shopkeeper.scene, { x: 8, y: 10 });
    while (game.clock.now < game.orderBook.orders[0].arrivesAt - 1) game.tick(0.5);
    expect(crateHasBoxes(game)).toBe(false);
    game.tick(0.5);
    expect(crateHasBoxes(game)).toBe(true);
  });

  it("stay until nothing waits and the last gram is out of the crate", () => {
    const game = ordered();
    must(game, { type: "waitForDelivery" });
    openAt(game, "crate");
    must(game, { type: "receiveOrder", orderId: "order-1" });
    expect(crateHasBoxes(game)).toBe(true);
    must(game, { type: "take", from: "crate", lotId, grams: 499 });
    expect(crateHasBoxes(game)).toBe(true);
    must(game, { type: "take", from: "crate", lotId, grams: 1 });
    expect(crateHasBoxes(game)).toBe(false);
    must(game, { type: "put", to: "crate" });
    expect(crateHasBoxes(game)).toBe(true);
  });

  it("stay for a second order still waiting, with the crate empty", () => {
    const game = ordered();
    must(game, {
      type: "placeOrder",
      supplierId: "harbour",
      basket: { "harbour-napa-cabbage-1kg": 1 },
    });
    must(game, { type: "waitForDelivery" });
    openAt(game, "crate");
    must(game, { type: "receiveOrder", orderId: "order-1" });
    must(game, { type: "take", from: "crate", lotId, grams: 500 });
    expect(game.kitchen.crate.grams).toBe(0);
    expect(crateHasBoxes(game)).toBe(true);
  });
});

const refused = { ok: false, reason: "notNow" };

describe("mountGame", () => {

  it("refuses every command before the game is ready, and after dispose", async () => {
    const [onError, onUi] = [vi.fn(), vi.fn()];
    // Nothing is loaded yet, so the host is not touched.
    const keeper = keeperOf();
    const onVisit = vi.fn();
    const game = mountGame({} as HTMLElement, onError, onUi, () => {}, keeper, onVisit);
    expect(game.dispatch({ type: "walk", goal: { x: 8, y: 7 } })).toEqual(refused);
    game.dispose();
    expect(game.dispatch({ type: "interact" })).toEqual(refused);
    await vi.dynamicImportSettled();
    expect(game.dispatch({ type: "interact" })).toEqual(refused);
    expect([onError.mock.calls, onUi.mock.calls, onVisit.mock.calls]).toEqual([[], [], []]);
    expect(keeper.close).toHaveBeenCalled();
    expect(keeper.keep).not.toHaveBeenCalled();
  });
});

/** A game that is ready to play, what it has told, and ways to poke it. */
async function mounted(keeper = keeperOf()) {
  const onVisit = vi.fn<(visit: Visit) => void>();
  const onUi = vi.fn<(game: GameSnapshot) => void>();
  const onPause = vi.fn<(paused: boolean) => void>();
  const onError = vi.fn();
  const game = mountGame(
    { appendChild: () => {} } as unknown as HTMLElement,
    onError,
    onUi,
    onPause,
    keeper,
    onVisit,
  );
  await vi.waitFor(() => expect(onUi).toHaveBeenCalled(), { timeout: 5000 });
  const app = apps.at(-1)!;
  /** Runs the ticker for so many seconds, as long as it is started. */
  const run = (seconds: number) => {
    for (let i = 0; i < Math.round(seconds * 60) && app.ticker.started; i++) {
      for (const step of app.ticker.steps) step();
    }
  };
  const ui = () => onUi.mock.lastCall![0];
  const world = () => app.stage.children.find((child) => child.visible) as Container;
  const camera = () => [world().x, world().y, world().scale.x];
  const actor = () => {
    const { x, y } = world().getChildByLabel("actor", true)!;
    return [x, y];
  };
  const must = (command: Command) => expect(game.dispatch(command)).toEqual({ ok: true });
  const goTo = (id: ObjectId) => {
    must({ type: "approach", id });
    for (let i = 0; i < 100 && ui().prompt?.id !== id; i++) run(0.1);
    expect(ui().prompt?.id).toBe(id);
  };
  const enterShop = () => {
    goTo("entry");
    must({ type: "interact" });
    run(0.5);
    expect(ui().scene).toBe("shop");
  };
  const pointer = (type: string, x: number, y: number, buttons = 1) =>
    app.canvas.dispatchEvent(
      event(type, { isPrimary: true, button: 0, buttons, pointerId: 1, clientX: x, clientY: y }),
    );
  const tap = (x: number, y: number) => {
    pointer("pointerdown", x, y);
    pointer("pointerup", x, y, 0);
  };
  const wheel = () =>
    app.canvas.dispatchEvent(
      event("wheel", { deltaY: -300, deltaMode: 0, ctrlKey: false, clientX: 600, clientY: 400 }),
    );
  const home = () => view.dispatchEvent(event("keydown", { key: "Home" }));
  const resize = (width: number, height: number) => {
    Object.assign(app.screen, { width, height });
    for (const resized of app.resized) resized();
  };
  const pauses = () => onPause.mock.calls.map(([paused]) => paused);
  return {
    game, app, run, ui, world, camera, actor, must, goTo, enterShop, pointer, tap,
    wheel, home, resize, pauses, onError, onUi, onVisit, keeper,
  };
}

describe("pauseSwitch", () => {
  const watched = () => {
    const onChange = vi.fn<(paused: boolean) => void>();
    const pause = pauseSwitch(document, window, onChange);
    return { pause, onChange, changes: () => onChange.mock.calls.map(([paused]) => paused) };
  };

  it("starts running on a page that is seen", () => {
    const { pause, changes } = watched();
    expect([pause.paused(), changes()]).toEqual([false, []]);
  });

  it("starts paused on a hidden page, and says so at once", () => {
    page.hidden = true;
    const { pause, changes } = watched();
    expect([pause.paused(), changes()]).toEqual([true, [true]]);
  });

  it("tells each real change once, whoever asked for it", () => {
    const { pause, changes } = watched();
    pause.set(true);
    pause.set(true);
    tabHidden(true);
    view.dispatchEvent(new Event("blur"));
    pause.set(false);
    pause.set(false);
    expect(changes()).toEqual([true, false]);
  });

  it.each([
    ["the tab is hidden", () => tabHidden(true)],
    ["the window loses focus", () => view.dispatchEvent(new Event("blur"))],
  ])("pauses when %s, and stays paused on return", (_, leave) => {
    const { pause, changes } = watched();
    leave();
    tabHidden(false);
    view.dispatchEvent(new Event("focus"));
    expect([pause.paused(), changes()]).toEqual([true, [true]]);
  });

  it("takes a tab coming back as no reason to pause again", () => {
    const { pause, changes } = watched();
    tabHidden(true);
    pause.set(false);
    tabHidden(false);
    expect(changes()).toEqual([true, false]);
  });

  it("says nothing once closed", () => {
    const { pause, onChange } = watched();
    pause.close();
    pause.set(true);
    tabHidden(true);
    view.dispatchEvent(new Event("blur"));
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("a paused game", () => {
  /** Where to tap for a walk on the street, well away from the door, at 1280×720. */
  const PAVEMENT = [640, 560] as const;

  it("refuses every command until it runs again", async () => {
    const { game, pauses, must } = await mounted();
    game.setPaused(true);
    expect(game.dispatch({ type: "walk", goal: { x: 8, y: 7 } })).toEqual(refused);
    expect(game.dispatch({ type: "interact" })).toEqual(refused);
    game.setPaused(false);
    must({ type: "walk", goal: { x: 8, y: 7 } });
    expect(pauses()).toEqual([true, false]);
    game.dispose();
  });

  it("takes the story's commands and stays paused, with nothing moving", async () => {
    const { game, app, run, ui, actor, tap, pauses, must, keeper } = await mounted();
    tap(...PAVEMENT);
    run(0.3);
    game.setPaused(true);
    const [at, now] = [actor(), ui().now];
    const still = () => {
      run(5);
      expect([pauses(), actor(), ui().now, app.ticker.started]).toEqual([[true], at, now, true]);
    };

    const kept = keeper.keep.mock.calls.length;
    must({ type: "declineStory" });
    expect([ui().story.joined, keeper.keep.mock.calls.length]).toEqual([false, kept + 1]);
    still();
    must({ type: "beginStory", shopName: "Lotus" });
    expect([ui().story.joined, ui().story.shopName]).toEqual([true, "Lotus"]);
    still();
    expect(game.dispatch({ type: "readPage", page: "founding" })).toEqual({ ok: false, reason: "notFound" });
    still();

    expect(game.dispatch({ type: "walk", goal: { x: 8, y: 7 } })).toEqual(refused);
    expect(game.dispatch({ type: "interact" })).toEqual(refused);
    game.dispose();
  });

  it("reads a journal page and stays paused", async () => {
    const saved = gameInShop();
    saved.story.pages = ["founding"];
    const { game, ui, pauses, must } = await mounted(keeperOf({ game: saved, awayMs: 1000 }));
    expect(ui().story.pages).toEqual(["founding"]);
    must({ type: "readPage", page: "founding" });
    expect([ui().story.pages, ui().story.read, pauses()]).toEqual([[], ["founding"], [true]]);
    game.dispose();
  });

  it("takes none of the story in a tab that does not have the game", async () => {
    const { game, keeper } = await mounted(keeperOf({ problem: "openElsewhere" }));
    expect(game.dispatch({ type: "declineStory" })).toEqual(refused);
    expect(keeper.keep).not.toHaveBeenCalled();
    game.dispose();
  });

  it("stops in mid-step, with the clock, and goes on from the same moment", async () => {
    const { game, run, ui, actor, tap } = await mounted();
    tap(...PAVEMENT);
    run(0.3);
    const [at, now] = [actor(), ui().now];
    game.setPaused(true);
    run(60);
    expect([actor(), ui().now]).toEqual([at, now]);
    game.setPaused(false);
    expect([actor(), ui().now]).toEqual([at, now]);
    run(0.1);
    expect(actor()).not.toEqual(at);
    // Two game minutes a second, so none of the paused minute came through.
    run(1);
    expect(ui().now).toBeLessThanOrEqual(now + 3);
    game.dispose();
  });

  it("holds a move through a door, and finishes it afterwards", async () => {
    const { game, run, ui, camera, goTo, must } = await mounted();
    goTo("entry");
    must({ type: "interact" });
    run(0.1);
    const midway = camera();
    game.setPaused(true);
    run(5);
    expect([ui().scene, camera()]).toEqual(["street", midway]);
    game.setPaused(false);
    run(0.3);
    expect(ui().scene).toBe("shop");
    game.dispose();
  });

  it("holds the view's glide to a panel, and finishes it afterwards", async () => {
    const { game, run, camera, goTo, enterShop, must } = await mounted();
    enterShop();
    // The fridge is on the right, where the sheet goes, so the view must move.
    goTo("fridge");
    const before = camera();
    must({ type: "interact" });
    run(0.1);
    const midway = camera();
    expect(midway).not.toEqual(before);
    game.setPaused(true);
    run(5);
    expect(camera()).toEqual(midway);
    game.setPaused(false);
    run(0.3);
    expect(camera()).not.toEqual(midway);
    game.dispose();
  });

  it("takes no tap, drag, wheel or Home", async () => {
    const { game, run, camera, actor, pointer, tap, wheel, home } = await mounted();
    wheel();
    const [seen, stood] = [camera(), actor()];
    game.setPaused(true);
    home();
    wheel();
    pointer("pointerdown", 600, 400);
    pointer("pointermove", 500, 300);
    pointer("pointerup", 500, 300, 0);
    tap(...PAVEMENT);
    expect(camera()).toEqual(seen);
    game.setPaused(false);
    run(1);
    expect(actor()).toEqual(stood);
    // The same three do something once it runs.
    home();
    expect(camera()).not.toEqual(seen);
    wheel();
    tap(...PAVEMENT);
    run(1);
    expect(actor()).not.toEqual(stood);
    game.dispose();
  });

  it("forgets a press begun before the pause", async () => {
    const { game, run, actor, pointer } = await mounted();
    const stood = actor();
    pointer("pointerdown", ...PAVEMENT);
    game.setPaused(true);
    game.setPaused(false);
    pointer("pointerup", ...PAVEMENT, 0);
    run(1);
    expect(actor()).toEqual(stood);
    game.dispose();
  });

  it("keeps the picture up with a window that changes size", async () => {
    const { game, camera, resize } = await mounted();
    game.setPaused(true);
    const wide = camera();
    resize(390, 800);
    expect(camera()).not.toEqual(wide);
    game.dispose();
  });

  it("is paused by a hidden tab, and still is on return, with no time gone by", async () => {
    const { game, app, run, ui, pauses } = await mounted();
    const { now } = ui();
    tabHidden(true);
    expect([pauses(), app.ticker.started]).toEqual([[true], false]);
    view.dispatchEvent(new Event("blur"));
    tabHidden(false);
    run(120);
    expect([pauses(), app.ticker.started, ui().now]).toEqual([[true], true, now]);
    expect(game.dispatch({ type: "interact" })).toEqual(refused);
    game.dispose();
  });

  it("opens paused if the tab was hidden before it was ready", async () => {
    page.hidden = true;
    const { game, app, run, ui, pauses } = await mounted();
    expect(pauses()).toEqual([true]);
    tabHidden(false);
    expect(app.ticker.started).toBe(true);
    run(5);
    expect(ui().now).toBe(420);
    game.setPaused(false);
    // Two game minutes a second, counted from where it was held.
    run(1.1);
    expect(ui().now).toBe(422);
    game.dispose();
  });

  it("reports nothing after dispose, and the next game starts running", async () => {
    const first = await mounted();
    first.game.setPaused(true);
    first.game.dispose();
    first.game.setPaused(false);
    view.dispatchEvent(new Event("blur"));
    expect(first.pauses()).toEqual([true]);

    const second = await mounted();
    expect(second.pauses()).toEqual([]);
    second.must({ type: "walk", goal: { x: 8, y: 7 } });
    second.game.dispose();
  });
});

describe("saving", () => {
  /** A game under way in the shop, as it comes back from a save. */
  const saved = () => loadGame(saveGame(gameInShop()))!;

  it("saves after what the player does, but not after each walk", async () => {
    const { game, must, goTo, run, keeper } = await mounted();
    goTo("entry");
    expect(keeper.keep).not.toHaveBeenCalled();
    must({ type: "interact" });
    expect(keeper.keep).toHaveBeenCalledTimes(1);
    run(0.5); // through the door
    expect(keeper.keep).toHaveBeenCalledTimes(2);
    expect(game.dispatch({ type: "closePanel" })).toEqual(refused);
    expect(keeper.keep).toHaveBeenCalledTimes(2);
    game.dispose();
  });

  it("saves every ten seconds of play, and as the game pauses", async () => {
    const { game, run, keeper } = await mounted();
    run(9.9);
    expect(keeper.keep).not.toHaveBeenCalled();
    run(0.2);
    expect(keeper.keep).toHaveBeenCalledTimes(1);
    game.setPaused(true);
    expect(keeper.keep).toHaveBeenCalledTimes(2);
    run(30);
    game.setPaused(false);
    expect(keeper.keep).toHaveBeenCalledTimes(2);
    game.dispose();
  });

  it("opens a saved game where it was, paused, and leaves the save alone until they go on", async () => {
    const opened = saved();
    const { game, run, ui, onVisit, onUi, pauses, keeper } = await mounted(
      keeperOf({ game: opened, awayMs: 5000 }),
    );
    expect(ui().scene).toBe("shop");
    expect(onVisit.mock.calls).toEqual([[{ awayMs: 5000, problem: null }]]);
    expect(onVisit.mock.invocationCallOrder[0]).toBeLessThan(onUi.mock.invocationCallOrder[0]);
    expect(pauses()).toEqual([true]);
    run(20);
    expect(opened.clock.now).toBe(saved().clock.now);
    expect(keeper.keep).not.toHaveBeenCalled();
    game.setPaused(false);
    run(10.1);
    expect(keeper.keep.mock.lastCall).toEqual([opened]);
    game.dispose();
  });

  it("holds a new game that took the place of an unreadable one, and starts any other", async () => {
    const lost = await mounted(keeperOf({ problem: "unreadable" }));
    expect(lost.pauses()).toEqual([true]);
    lost.game.dispose();
    const unsaved = await mounted(keeperOf({ problem: "unavailable" }, () => false));
    expect(unsaved.pauses()).toEqual([]);
    unsaved.game.dispose();
  });

  it("writes a game down as soon as a returning player goes on, and only that once", async () => {
    const { game, keeper } = await mounted(keeperOf({ game: saved(), awayMs: 5000 }));
    game.setPaused(false);
    expect(keeper.keep).toHaveBeenCalledTimes(1);
    game.setPaused(true);
    game.setPaused(false);
    expect(keeper.keep).toHaveBeenCalledTimes(2);
    game.dispose();
  });

  it("saves the new morning after a night, and answers whether it was written", async () => {
    let works = true;
    const opened = saved();
    const { game, goTo, must, keeper } = await mounted(keeperOf({ game: opened }, () => works));
    goTo("sign");
    must({ type: "interact" });
    must({ type: "sleep" });
    expect(await game.saved()).toBe(true);
    expect(keeper.keep.mock.lastCall).toEqual([opened]);
    expect([opened.clock.day, opened.clock.minuteOfDay, opened.panel]).toEqual([2, 7 * 60, null]);
    works = false;
    must({ type: "startNextMorning" });
    expect(await game.saved()).toBe(false);
    game.dispose();
  });

  it("never runs or saves a game that is open in another tab", async () => {
    const { game, run, ui, pauses, keeper } = await mounted(
      keeperOf({ game: saved(), awayMs: 0, problem: "openElsewhere" }),
    );
    const { now } = ui();
    game.setPaused(false);
    run(20);
    expect(pauses()).toEqual([true]);
    expect(ui().now).toBe(now);
    expect(game.dispatch({ type: "walk", goal: { x: 5, y: 6 } })).toEqual(refused);
    expect(keeper.keep).not.toHaveBeenCalled();
    game.dispose();
  });

  it("tells once that saving stopped, and once that it works again", async () => {
    let works = true;
    const { game, onVisit, keeper } = await mounted(keeperOf({}, () => works));
    const pauseTwice = async () => {
      for (let i = 0; i < 2; i++) {
        game.setPaused(true);
        game.setPaused(false);
        await keeper.keep.mock.results.at(-1)!.value;
      }
      await Promise.resolve();
    };
    await pauseTwice();
    works = false;
    await pauseTwice();
    works = true;
    await pauseTwice();
    expect(onVisit.mock.calls.map(([{ problem }]) => problem)).toEqual([null, "unavailable", null]);
    game.dispose();
    expect(keeper.close).toHaveBeenCalled();
  });
});

describe("the outline round a spot", () => {
  it("shows only while there is something to do there", async () => {
    const opened = gameInShop();
    const { game, run, world, must, goTo } = await mounted(keeperOf({ game: opened }));
    const outlines = () =>
      world()
        .getChildrenByLabel("outline", true)
        .filter(({ visible }) => visible).length;
    must({ type: "approach", id: "table" });
    run(6);
    expect(opened.shopkeeper.site?.id).toBe("table");
    expect(outlines()).toBe(0);
    // The moment there is, though the player stands still.
    opened.guests.tableDirty = true;
    opened.changes += 1;
    run(0.1);
    expect(outlines()).toBe(1);
    goTo("sign");
    expect(outlines()).toBe(1);
    must({ type: "interact" });
    expect(outlines()).toBe(0);
    game.dispose();
  });
});

describe("where a guest is drawn", () => {
  const guest = (fields: Partial<GuestView>): GuestView => ({
    id: "guest-1-1", look: 0, state: "atDoor", place: 0, words: "", ticket: null,
    patienceEnds: null, ...fields,
  });

  it("stands those in line at their places, first and second", () => {
    expect(guestStands(guest({ place: 0 }))).toEqual({ at: cellCenter(guestPlaces.waiting[0]), seated: false });
    expect(guestStands(guest({ place: 1, state: "ordered" }))).toEqual({
      at: cellCenter(guestPlaces.waiting[1]),
      seated: false,
    });
  });

  it("stands one on the way to the table beside the stool, and then sits them on it", () => {
    expect(guestStands(guest({ place: null, state: "sittingDown" }))).toEqual({
      at: cellCenter(guestPlaces.besideSeat),
      seated: false,
    });
    for (const state of ["seated", "eating", "done"] as const) {
      expect(guestStands(guest({ place: null, state }))).toEqual({ at: guestPlaces.seat, seated: true });
    }
  });

  it.each([
    ["bare", [], false],
    ["bare", ["atDoor", "seated"], false],
    ["laid", ["eating"], false],
    ["laid", ["done", "ordered"], false],
    ["dirty", [], true],
    ["dirty", ["ordered"], true],
  ] as const)("shows the table %s with %j, dirty: %s", (table, states, tableDirty) => {
    const guests = states.map((state) => guest({ state }));
    expect(tableState({ ...new Game().snapshot(), guests, tableDirty })).toBe(table);
  });
});

describe("the guests in the shop", () => {
  const must = (game: Game, command: Command) =>
    expect(game.dispatch(command)).toEqual({ ok: true });

  /** A practice day just opened, with broth and a Garden tray in hand. */
  function open(): Game {
    const game = gameInShop();
    game.kitchen.stove.servings = 8;
    game.shopkeeper.trays = [{ id: "tray-1", potId: "garden", portions: [] }];
    openAt(game, "sign");
    must(game, { type: "openShop", hours: 2 });
    must(game, { type: "closePanel" });
    return game;
  }

  /** Lets the game's minutes pass, without the screen, until `test` holds. */
  function until(game: Game, test: () => boolean): void {
    for (let i = 0; i < 500 && !test(); i++) game.tick(2);
    expect(test()).toBe(true);
  }

  const stateOf = (game: Game, i: number) => guestState(game.guests.list[i], game.clock.now);

  async function watched() {
    const opened = open();
    const screen = await mounted(keeperOf({ game: opened }));
    /** Puts a change made straight to the game on the screen. */
    const show = () => {
      opened.changes += 1;
      screen.run(0.02);
    };
    const figure = (i: number) => screen.world().getChildByLabel(`guest-1-${i}`, true) as Container | null;
    /** Which of the guest's two pictures shows, and where their feet are. */
    const drawn = (i: number) => {
      const art = figure(i)!;
      const pose = art.children.find(({ visible }) => visible)!.label;
      return [pose, art.x, art.y];
    };
    const at = (world: Point) => {
      const { x, y } = project(world);
      return [x, y];
    };
    /** The one of three pictures that shows. */
    const picture = (piece: string, of: number) => {
      const art = screen.world().getChildByLabel(piece, true)!;
      expect(art.children).toHaveLength(of);
      return art.children.findIndex(({ visible }) => visible);
    };
    /** Taps `up` px above a world point. */
    const tapAbove = (point: Point, up: number) => {
      const { x, y, scale } = screen.world();
      const px = project(point);
      screen.tap(x + px.x * scale.x, y + (px.y - up) * scale.x);
      for (let i = 0; i < 60; i++) screen.run(0.1);
    };
    return { ...screen, opened, show, figure, drawn, at, picture, tapAbove };
  }

  it("draws one picture for each, where they are, and none once they have gone", async () => {
    const { game, opened, show, figure, drawn, at, world } = await watched();
    expect(figure(1)).toBeNull();
    until(opened, () => stateOf(opened, 0) === "atDoor");
    // The first has a ticket and no table yet, so the second waits behind.
    opened.guests.tableDirty = true;
    opened.guests.takeOrder(opened.guests.list[0], "garden", opened.clock.now);
    until(opened, () => stateOf(opened, 1) === "atDoor");
    show();
    expect(drawn(1)).toEqual(["standing", ...at(cellCenter(guestPlaces.waiting[0]))]);
    expect(drawn(2)).toEqual(["standing", ...at(cellCenter(guestPlaces.waiting[1]))]);
    opened.guests.clearTable(opened.clock.now);
    show();
    expect(drawn(1)).toEqual(["standing", ...at(cellCenter(guestPlaces.besideSeat))]);
    expect(drawn(2)).toEqual(["standing", ...at(cellCenter(guestPlaces.waiting[0]))]);
    until(opened, () => stateOf(opened, 0) === "seated");
    show();
    expect(drawn(1)).toEqual(["seated", ...at(guestPlaces.seat)]);
    expect(world().getChildrenByLabel(/^guest-1-\d+$/, true)).toHaveLength(2);
    opened.guests.sendHome(opened.clock.now);
    show();
    expect([figure(1), figure(2)]).toEqual([null, null]);
    game.dispose();
  });

  it("lays the table, leaves it dirty and turns the sign with the snapshot", async () => {
    const { game, opened, show, picture } = await watched();
    const [table, sign] = [() => picture("table", 3), () => picture("sign", 2)];
    expect([table(), sign()]).toEqual([0, 1]);
    until(opened, () => stateOf(opened, 0) === "atDoor");
    opened.guests.takeOrder(opened.guests.list[0], "garden", opened.clock.now);
    show();
    // Seated and waiting: nothing is on the table yet.
    expect(table()).toBe(0);
    until(opened, () => stateOf(opened, 0) === "seated");
    opened.guests.serve(opened.guests.list[0], opened.clock.now);
    show();
    expect(table()).toBe(1);
    opened.guests.leave(opened.guests.list[0], "paid", opened.clock.now);
    show();
    expect(table()).toBe(2);
    opened.day.phase = "closing";
    show();
    expect(sign()).toBe(0);
    game.dispose();
  });

  it("outlines whoever E would ask, and takes a tap on the guest waiting", async () => {
    const { game, opened, show, world, at, tapAbove } = await watched();
    const outline = () =>
      world()
        .getChildrenByLabel("outline", true)
        .filter(({ visible }) => visible)
        .map(({ parent }) => [parent!.x, parent!.y]);
    until(opened, () => stateOf(opened, 0) === "atDoor");
    show();
    tapAbove(cellCenter(guestPlaces.waiting[0]), 45);
    expect(game.siteInReach()).toBe("guests");
    expect(outline()).toEqual([at(cellCenter(guestPlaces.waiting[0]))]);
    // The second in line, once the first has a ticket and no table yet.
    opened.guests.tableDirty = true;
    opened.guests.takeOrder(opened.guests.list[0], "garden", opened.clock.now);
    until(opened, () => stateOf(opened, 1) === "atDoor");
    show();
    expect(outline()).toEqual([at(cellCenter(guestPlaces.waiting[1]))]);
    game.dispose();
  });

  it("takes a tap on the guest at the table as one on the table", async () => {
    const { game, opened, show, tapAbove } = await watched();
    until(opened, () => stateOf(opened, 0) === "atDoor");
    opened.guests.takeOrder(opened.guests.list[0], "garden", opened.clock.now);
    until(opened, () => stateOf(opened, 0) === "seated");
    show();
    // Their head, above the table's own shape.
    tapAbove(guestPlaces.seat, 50);
    expect(game.siteInReach()).toBe("table");
    game.dispose();
  });
});

describe("the light of the day", () => {
  const gameAt = (hours: number, game = new Game()) => {
    game.clock.now = hours * 60;
    return game;
  };
  /** The base tints under one child of a room, seen or not. */
  const tints = (app: FakeApp, room: string, child: string) => {
    const art = app.stage.getChildByLabel(room)!.getChildByLabel(child, true)!;
    return [...new Set(art.getChildrenByLabel("base", true).map((base) => base.tint))];
  };
  const outside = (hours: number) => [lightAt(hours * 60).base];
  const inside = (hours: number) => [lightAt(hours * 60, true).base];

  it("is on both rooms and the sky from the first frame of a saved evening, paused", async () => {
    const { app, pauses } = await mounted(keeperOf({ game: gameAt(20), awayMs: 1000 }));
    expect(pauses()).toEqual([true]);
    expect(tints(app, "street", "terrain")).toEqual(outside(20));
    expect(tints(app, "street", "building-0")).toEqual(outside(20));
    // Lamp light on the shopkeeper out of doors too, to be found after dark.
    expect(tints(app, "street", "actor")).toEqual(inside(20));
    expect(tints(app, "shop", "terrain")).toEqual(inside(20));
    expect(tints(app, "shop", "fridge")).toEqual(inside(20));
    expect(paintSky.mock.calls).toEqual([[lightAt(20 * 60).sky]]);
  });

  it("stays on the shopkeeper through the door", async () => {
    const { app, enterShop } = await mounted(keeperOf({ game: gameAt(22) }));
    enterShop();
    expect(tints(app, "shop", "actor")).toEqual(inside(22));
  });

  it("is right at once when the clock jumps, and stands still while paused", async () => {
    const opened = gameAt(12);
    const { game, app, run } = await mounted(keeperOf({ game: opened }));
    opened.clock.now = 31 * 60;
    opened.changes += 1;
    run(0.02);
    expect(tints(app, "street", "terrain")).toEqual(outside(7));
    paintSky.mockClear();
    game.setPaused(true);
    run(5);
    expect(paintSky).not.toHaveBeenCalled();
    expect(tints(app, "street", "terrain")).toEqual(outside(7));
  });

  it("falls on a guest who comes later", async () => {
    const opened = gameInShop();
    opened.kitchen.stove.servings = 8;
    opened.shopkeeper.trays = [{ id: "tray-1", potId: "garden", portions: [] }];
    openAt(opened, "sign");
    expect(opened.dispatch({ type: "openShop", hours: 2 }).ok).toBe(true);
    expect(opened.dispatch({ type: "closePanel" }).ok).toBe(true);
    const { app, run } = await mounted(keeperOf({ game: opened }));
    const guest = () => app.stage.getChildByLabel("shop")!.getChildByLabel("guest-1-1", true);
    expect(guest()).toBeNull();
    for (let i = 0; i < 500 && !guest(); i++) {
      opened.tick(2);
      run(0.02);
    }
    expect(tints(app, "shop", "guest-1-1")).toEqual([lightAt(opened.clock.minuteOfDay, true).base]);
    expect(lightAt(opened.clock.minuteOfDay, true).base).not.toBe(lightAt(17 * 60 + 30, true).base);
  });
});
