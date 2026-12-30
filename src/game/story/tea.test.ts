import { describe, expect, it } from "vitest";
import { chooseTea, makePot, minutes, must, teaLunch, tray, until, walk, withBroth } from "../../components/ShopNews.fake";
import type { Command, Refusal } from "../core/commands";
import type { Game } from "../core/game";
import { openAt, scenes } from "../core/game.fake";
import { loadGame, saveGame } from "../core/save";
import { mushrooms } from "../kitchen/lot.fake";
import { patienceEnds } from "../service/guests";
import { foodBalance } from "../trade/report";

const refused = (game: Game, command: Command, reason: Refusal) => {
  const before = JSON.stringify(saveGame(game));
  expect([command, game.dispatch(command)]).toEqual([command, { ok: false, reason }]);
  expect(JSON.stringify(saveGame(game))).toBe(before);
};
const copyOf = (game: Game) => JSON.parse(JSON.stringify(saveGame(game)));
const reload = (game: Game) => loadGame(copyOf(game), scenes)!;
const prompt = (game: Game) => game.snapshot().prompt?.label ?? null;
const cups = (game: Game) => game.snapshot().tea.cups;
const bought = (game: Game) => game.cashbook.entries.filter(({ reason }) => reason === "tea").length;
/** Lets time pass until there are `count` guests in line. */
const inLine = (game: Game, count: number) => until(game, () => game.guests.line(game.clock.now).length === count);
const guest = (game: Game, index: number) => game.guests.list[index];
const pour = (game: Game) => {
  walk(game, "guests");
  expect(prompt(game)).toBe("Pour tea");
  must(game, { type: "interact" });
};
const ask = (game: Game, index: number) => {
  openAt(game, "guests");
  must(game, { type: "takeOrder", guestId: guest(game, index).id, potId: "garden" });
  must(game, { type: "closePanel" });
};
const leftAfter = (game: Game, index: number) => {
  until(game, () => guest(game, index).left !== null);
  return guest(game, index).leftAt!;
};

describe("making tea", () => {
  it("costs ¥1.00 at once and takes 2 minutes", () => {
    const game = teaLunch();
    openAt(game, "island");
    expect(game.snapshot().tea).toEqual({ cups: 0, mayMake: true });
    const { now } = game.clock;
    must(game, { type: "makeTea" });
    expect(game.snapshot()).toMatchObject({
      cashCents: 3900,
      tea: { cups: 4, mayMake: false },
      work: { what: "makeTea", from: now, until: now + 2 },
      report: { teaCents: 100, spentCents: 0 },
    });
    refused(game, { type: "putTeaAway" }, "busy");
  });

  it("can be done again once the pot is gone, and in the closing minutes", () => {
    const game = teaLunch();
    makePot(game);
    openAt(game, "island");
    must(game, { type: "putTeaAway" });
    must(game, { type: "makeTea" });
    expect([bought(game), game.snapshot().cashCents]).toEqual([2, 3800]);
    until(game, () => game.work === null);
    must(game, { type: "putTeaAway" });
    inLine(game, 1);
    ask(game, 0);
    openAt(game, "sign");
    must(game, { type: "closeShop" });
    expect(game.day.phase).toBe("closing");
    openAt(game, "island");
    must(game, { type: "makeTea" });
  });

  it("is only at the island", () => {
    const game = teaLunch();
    refused(game, { type: "makeTea" }, "notNow");
    openAt(game, "fridge");
    refused(game, { type: "makeTea" }, "notNow");
  });

  it("is only during a lunch", () => {
    const game = chooseTea(withBroth());
    openAt(game, "island");
    expect(game.snapshot().tea.mayMake).toBe(false);
    refused(game, { type: "makeTea" }, "notNow");
  });

  it.each(["asItIs", "smallMenu"] as const)("is only with tea chosen, not %s", (welcome) => {
    const game = teaLunch();
    game.story.choose(welcome);
    openAt(game, "island");
    expect(game.snapshot().tea.mayMake).toBe(false);
    refused(game, { type: "makeTea" }, "notNow");
  });

  it("needs empty hands", () => {
    const game = teaLunch();
    game.shopkeeper.trays = [tray("garden")];
    openAt(game, "island");
    expect(game.snapshot().tea.mayMake).toBe(false);
    refused(game, { type: "makeTea" }, "handsFull");
    game.shopkeeper.trays = [];
    must(game, { type: "makeTea" });
    until(game, () => game.work === null);
    refused(game, { type: "makeTea" }, "handsFull");
  });

  it("needs the money", () => {
    const game = teaLunch();
    game.cashbook.record({ id: "spent", at: game.clock.now, reason: "order", cents: -3901 });
    openAt(game, "island");
    expect(game.snapshot().tea.mayMake).toBe(false);
    refused(game, { type: "makeTea" }, "tooExpensive");
    game.cashbook.record({ id: "found", at: game.clock.now, reason: "opening", cents: 1 });
    must(game, { type: "makeTea" });
  });
});

it("fills the hands: nothing else can be taken", () => {
  const game = teaLunch();
  game.kitchen.island.add(mushrooms(500));
  game.kitchen.island.addTray(tray("garden", 2));
  makePot(game);
  openAt(game, "island");
  const [{ lot }] = game.kitchen.island.contents;
  refused(game, { type: "take", from: "island", lotId: lot.id, grams: 100 }, "handsFull");
  refused(game, { type: "takeTray", from: "island", trayId: "tray-garden-2" }, "handsFull");
  refused(game, { type: "put", to: "island" }, "handsEmpty");
  must(game, { type: "closePanel" });
  game.kitchen.dishes.use();
  game.kitchen.stove.heat(tray("garden", 3), game.clock.now);
  until(game, () => game.clock.now >= game.kitchen.stove.pots[0].readyAt);
  walk(game, "stove");
  expect(prompt(game)).toBe("Use stove");
  refused(game, { type: "lift" }, "handsFull");
  game.kitchen.dishes.use();
  game.kitchen.dishes.load({ clean: 6, dirty: 1 });
  walk(game, "sink");
  expect(prompt(game)).toBeNull();
  refused(game, { type: "wash" }, "handsFull");
  game.guests.tableDirty = true;
  walk(game, "table");
  expect(prompt(game)).toBeNull();
  refused(game, { type: "clearTable" }, "handsFull");
});

describe("pouring", () => {
  it("gives everybody in line a cup, and after that E asks for the order, tea in hand", () => {
    const game = teaLunch();
    makePot(game);
    inLine(game, 2);
    pour(game);
    expect(cups(game)).toBe(2);
    expect(game.snapshot().guests.map(({ cup }) => cup)).toEqual([true, true]);
    expect(prompt(game)).toBe("Talk to the guest");
    refused(game, { type: "pourTea" }, "notFound");
    must(game, { type: "interact" });
    expect(game.panel).toBe("guests");
    must(game, { type: "takeOrder", guestId: guest(game, 0).id, potId: "garden" });
    expect(cups(game)).toBe(2);
  });

  it("serves the first to come first while there are cups", () => {
    const game = teaLunch();
    makePot(game);
    inLine(game, 2);
    game.shopkeeper.tea = 1;
    pour(game);
    expect(cups(game)).toBe(0);
    expect(game.snapshot().guests.map(({ cup }) => cup)).toEqual([true, undefined]);
    expect(prompt(game)).toBe("Talk to the guest");
  });

  it("is at the door, with tea, and somebody without a cup", () => {
    const game = teaLunch();
    makePot(game);
    walk(game, "guests");
    expect(prompt(game)).toBeNull();
    refused(game, { type: "pourTea" }, "notFound");
    inLine(game, 1);
    walk(game, "table");
    refused(game, { type: "pourTea" }, "notNow");
    // With tea in hand E pours, so the sheet is opened without it.
    game.shopkeeper.tea = 0;
    openAt(game, "guests");
    game.shopkeeper.tea = 4;
    refused(game, { type: "pourTea" }, "notNow");
    game.shopkeeper.tea = 0;
    walk(game, "guests");
    expect(prompt(game)).toBe("Talk to the guest");
    refused(game, { type: "pourTea" }, "handsEmpty");
  });

  it("gives nothing to whoever has the table", () => {
    const game = teaLunch();
    inLine(game, 1);
    ask(game, 0);
    makePot(game);
    walk(game, "guests");
    expect(prompt(game)).toBeNull();
    refused(game, { type: "pourTea" }, "notFound");
  });
});

describe("a cup", () => {
  it("adds 10 minutes to the wait to be asked", () => {
    const game = teaLunch();
    makePot(game);
    inLine(game, 1);
    pour(game);
    expect(game.snapshot().guests[0].patienceEnds).toBe(guest(game, 0).arrivesAt + 40);
    expect(leftAfter(game, 0)).toBe(guest(game, 0).arrivesAt + 40);
    expect(guest(game, 0).left).toBe("notAsked");
  });

  it("adds 10 minutes to the wait for food", () => {
    const game = teaLunch();
    inLine(game, 1);
    ask(game, 0);
    until(game, () => game.guests.atTable(game.clock.now) !== undefined);
    // The first is at the table now. The next one orders and waits in line.
    inLine(game, 1);
    ask(game, 1);
    makePot(game);
    pour(game);
    expect(leftAfter(game, 1)).toBe(guest(game, 1).orderedAt! + 55);
    expect(guest(game, 1).left).toBe("waitedTooLong");
  });

  it("counts only until they are asked, when poured before, and there is no second one", () => {
    const game = teaLunch();
    makePot(game);
    inLine(game, 1);
    pour(game);
    // Asked in the same minute as poured, too.
    ask(game, 0);
    expect(patienceEnds(guest(game, 0))).toBe(guest(game, 0).orderedAt! + 45);
    const before = cups(game);
    walk(game, "guests");
    refused(game, { type: "pourTea" }, "notFound");
    expect(cups(game)).toBe(before);
  });
});

describe("what is left", () => {
  it("is put away at the island, with no money back", () => {
    const game = teaLunch();
    makePot(game);
    refused(game, { type: "putTeaAway" }, "notNow");
    openAt(game, "island");
    must(game, { type: "putTeaAway" });
    expect(game.snapshot()).toMatchObject({ cashCents: 3900, tea: { cups: 0, mayMake: true } });
    refused(game, { type: "putTeaAway" }, "handsEmpty");
  });

  it.each(["closing time", "the next morning"])("is gone when the lunch ends at %s", (end) => {
    const game = teaLunch();
    makePot(game);
    if (end === "closing time") until(game, () => !game.day.inService);
    else must(game, { type: "startNextMorning" });
    expect(cups(game)).toBe(0);
    expect(game.snapshot().story.shifts).toMatchObject([{ teaCents: 100, cups: 0 }]);
  });
});

it("stands on a line of its own, apart from the food", () => {
  const game = teaLunch();
  makePot(game);
  openAt(game, "island");
  must(game, { type: "putTeaAway" });
  must(game, { type: "makeTea" });
  const { report, result, cashCents } = game.snapshot();
  expect(report).toMatchObject({ teaCents: 200, spentCents: 0, openingCents: 4000, earnedCents: 0 });
  expect(cashCents).toBe(3800);
  expect(foodBalance(report)).toBe(0);
  expect(result).toMatchObject({ orderedCents: 0, soldCents: 0 });
});

it("records the tea of each lunch, and who only stayed for it", () => {
  const game = teaLunch();
  makePot(game);
  inLine(game, 2);
  pour(game);
  until(game, () => game.clock.now === guest(game, 0).arrivesAt + 31);
  ask(game, 0);
  until(game, () => !game.day.inService);
  expect(game.snapshot().story.shifts).toMatchObject([{ teaCents: 100, cups: 2, stayedForTea: 1 }]);
  // The next lunch counts its own tea only.
  openAt(game, "sign");
  must(game, { type: "sleep" });
  game.kitchen.stove.load({ ...game.kitchen.stove.save(), servings: 8 });
  until(game, () => game.day.mayOpen(game.clock.minuteOfDay));
  openAt(game, "sign");
  must(game, { type: "openShop", hours: 2 });
  until(game, () => !game.day.inService);
  expect(game.snapshot().story.shifts[1]).toMatchObject({ teaCents: 0, cups: 0, stayedForTea: 0 });
});

describe("saved games", () => {
  it("come back with the tea in hand and the cups poured, charged once", () => {
    const game = teaLunch();
    openAt(game, "island");
    must(game, { type: "makeTea" });
    const brewing = reload(game);
    expect([cups(brewing), bought(brewing), brewing.work?.what]).toEqual([4, 1, "makeTea"]);
    until(game, () => game.work === null);
    must(game, { type: "closePanel" });
    inLine(game, 2);
    pour(game);
    const again = reload(game);
    again.shopkeeper.enter(scenes.shop, scenes.shop.spawn);
    expect([cups(again), bought(again), again.snapshot().cashCents]).toEqual([2, 1, 3900]);
    expect(again.snapshot().guests).toEqual(game.snapshot().guests);
    walk(again, "guests");
    expect(prompt(again)).toBe("Talk to the guest");
    refused(again, { type: "pourTea" }, "notFound");
    until(again, () => !again.day.inService);
    expect(again.snapshot().story.shifts).toMatchObject([{ teaCents: 100, cups: 2 }]);
  });

  it("from before tea load with none", () => {
    const game = teaLunch();
    minutes(game, 10);
    until(game, () => !game.day.inService);
    const data = copyOf(game);
    const [{ teaCents, cups: poured, stayedForTea, ...shift }] = data.story.shifts;
    expect([teaCents, poured, stayedForTea]).toEqual([0, 0, 0]);
    data.story.shifts = [shift];
    delete data.shopkeeper.tea;
    const older = loadGame(data, scenes)!;
    expect(older.snapshot().tea.cups).toBe(0);
    expect(older.snapshot().story.shifts).toEqual([{ ...shift, teaCents: 0, cups: 0, stayedForTea: 0 }]);
  });

  it.each([5, -1, 1.5, "4", null])("with %j cups in hand cannot be read", (tea) => {
    const data = copyOf(teaLunch());
    data.shopkeeper.tea = tea;
    expect(loadGame(data, scenes)).toBeNull();
  });

  it.each<[string, object]>([
    ["a minus for tea", { teaCents: -100 }],
    ["half a cup", { cups: 0.5 }],
    ["a count that is text", { stayedForTea: "one" }],
    ["more cups than guests", { cups: 99 }],
    ["more kept than had a cup", { stayedForTea: 1, cups: 0 }],
  ])("with %s in a lunch cannot be read", (_, changed) => {
    const game = teaLunch();
    until(game, () => !game.day.inService);
    const data = copyOf(game);
    expect(loadGame(data, scenes)).not.toBeNull();
    Object.assign(data.story.shifts[0], changed);
    expect(loadGame(data, scenes)).toBeNull();
  });
});
