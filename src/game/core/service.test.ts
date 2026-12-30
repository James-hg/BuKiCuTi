import { describe, expect, it } from "vitest";
import { brothSteps, menu, type PotId } from "../content/menu";
import { mushrooms } from "../kitchen/lot.fake";
import { foodBalance } from "../trade/report";
import type { ObjectId } from "../types";
import type { Command, Refusal } from "./commands";
import type { Game } from "./game";
import { gameInShop, openAt } from "./game.fake";
import type { Panel } from "./snapshot";

const must = (game: Game, command: Command) => expect([command, game.dispatch(command)]).toEqual([command, { ok: true }]);
const refused = (game: Game, command: Command, reason: Refusal) => {
  const before = JSON.stringify(game.snapshot());
  expect([command, game.dispatch(command)]).toEqual([command, { ok: false, reason }]);
  expect(JSON.stringify(game.snapshot())).toBe(before);
};
const sound = (game: Game) => {
  const { report } = game.snapshot();
  expect(foodBalance(report)).toBe(0);
  expect(report.openingCents - report.spentCents + report.earnedCents).toBe(report.cashCents);
};
/** Lets game minutes pass, whatever the pace. */
const wait = (game: Game, minutes: number) => {
  const end = game.clock.now + minutes;
  while (game.clock.now < end) game.tick(0.1);
};
const until = (game: Game, met: () => boolean) => {
  for (let i = 0; i < 100_000 && !met(); i++) game.tick(0.1);
  expect(met()).toBe(true);
};
const goTo = (game: Game, id: ObjectId) => {
  until(game, () => game.work === null);
  if (game.panel) must(game, { type: "closePanel" });
  must(game, { type: "approach", id });
  until(game, () => game.shopkeeper.site?.id === id);
};
const open = (game: Game, id: ObjectId & Panel) => {
  until(game, () => game.work === null);
  openAt(game, id);
};
const press = (game: Game, id: ObjectId, label: string) => {
  goTo(game, id);
  until(game, () => game.snapshot().prompt?.label === label);
  must(game, { type: "interact" });
};

/** Food on the island as if just bought, paid for by nobody. */
function stock(game: Game, foods: Partial<Record<"napaCabbage" | "mushrooms" | "beef" | "onions" | "beefBones", number>>) {
  const lines = Object.entries(foods).map(([foodId, grams]) => ({
    offerId: foodId, foodId: foodId as "beef", packs: 1, grams, costCents: grams,
  }));
  const id = `gift-${game.orderBook.orders.length + 1}`;
  const { now } = game.clock;
  game.orderBook.load([
    ...game.orderBook.orders,
    { id, supplierId: "harbour", lines, totalCents: 0, placedAt: now, arrivesAt: now, receivedAt: now },
  ]);
  for (const { foodId, grams, costCents } of lines) {
    game.kitchen.island.add(mushrooms(grams, 0, { id: `${id}/${foodId}`, foodId, orderId: id, grams, costCents }));
  }
}
function learn(game: Game) {
  open(game, "book");
  must(game, { type: "study" });
  open(game, "stove");
  must(game, { type: "practise", steps: brothSteps });
}
/** Broth ready, and these trays on the island. */
function ready(trays: PotId[] = ["garden"], game = gameInShop()): Game {
  learn(game);
  stock(game, { onions: 500, beefBones: 1000, napaCabbage: 2000, mushrooms: 1000, beef: 1000 });
  until(game, () => game.work === null);
  must(game, { type: "cookBroth" });
  open(game, "island");
  for (const potId of trays) {
    until(game, () => game.work === null);
    must(game, { type: "makeTray", potId });
  }
  until(game, () => game.kitchen.stove.servings === 8 && game.work === null);
  return game;
}
function openShop(game: Game, hours = 4) {
  open(game, "sign");
  must(game, { type: "openShop", hours });
}
const trayOf = (game: Game, potId: PotId) => game.kitchen.island.trays.find((tray) => tray.potId === potId)!;
function pickUp(game: Game, ...potIds: PotId[]) {
  open(game, "island");
  for (const potId of potIds) must(game, { type: "takeTray", from: "island", trayId: trayOf(game, potId).id });
}
function askNext(game: Game, write?: PotId): string {
  until(game, () => game.guests.toAsk(game.clock.now) !== undefined);
  open(game, "guests");
  const guest = game.guests.toAsk(game.clock.now)!;
  must(game, { type: "takeOrder", guestId: guest.id, potId: write ?? guest.wants });
  return guest.id;
}
const guest = (game: Game, id: string) => game.guests.list.find((each) => each.id === id)!;

describe("learning the broth", () => {
  it.each([["book", "book"], ["orders", "cook"]] as const)("can be taught at the %s alone", (panel, teacher) => {
    const game = gameInShop();
    open(game, "stove");
    refused(game, { type: "practise", steps: brothSteps }, "notNow");
    refused(game, { type: "cookBroth" }, "notNow");
    open(game, panel);
    must(game, { type: "study" });
    expect(game.snapshot().recipe).toEqual({ taughtBy: teacher, lastTry: null, tries: 0, learned: false });
    expect(game.snapshot().work).toMatchObject({ what: "study", until: game.clock.now + 20 });
    // Putting the sheet away stops nothing, and frees nobody.
    must(game, { type: "closePanel" });
    refused(game, { type: "interact" }, "busy");
    wait(game, 19);
    expect(game.work).not.toBeNull();
    wait(game, 1);
    expect(game.work).toBeNull();
    open(game, panel);
    refused(game, { type: "study" }, "notNow");
    open(game, "stove");
    refused(game, { type: "practise", steps: ["brownOnions"] }, "badSteps");
    must(game, { type: "practise", steps: ["addWater", "brownOnions", "addBones", "simmer"] });
    expect(game.snapshot().recipe).toMatchObject({ lastTry: "burnt", learned: false });
    wait(game, 10);
    refused(game, { type: "cookBroth" }, "notNow");
    must(game, { type: "practise", steps: brothSteps });
    wait(game, 10);
    expect(game.snapshot().recipe).toMatchObject({ lastTry: "good", learned: true, tries: 2 });
    refused(game, { type: "practise", steps: brothSteps }, "notNow");
    // Practice uses free samples.
    expect(game.snapshot().cashCents).toBe(4000);
    refused(game, { type: "cookBroth" }, "missingFood");
  });

  it("is not taught anywhere else", () => {
    const game = gameInShop();
    for (const panel of ["fridge", "stove", "island", "sign"] as const) {
      open(game, panel);
      refused(game, { type: "study" }, "notNow");
    }
  });
});

describe("cooking", () => {
  it("turns onions and bones into eight servings", () => {
    const game = gameInShop();
    learn(game);
    stock(game, { onions: 700, beefBones: 1000 });
    until(game, () => game.work === null);
    must(game, { type: "cookBroth" });
    wait(game, 5);
    refused(game, { type: "cookBroth" }, "stoveFull");
    expect(game.snapshot().report).toMatchObject({ usedGrams: 1500, storedGrams: 200 });
    wait(game, 84);
    expect(game.snapshot().stove).toMatchObject({ servings: 0 });
    wait(game, 1);
    expect(game.snapshot().stove).toMatchObject({ servings: 8, brothReadyAt: null });
    sound(game);
  });

  it("portions a tray at the island from what lies there", () => {
    const game = gameInShop();
    stock(game, { napaCabbage: 500, mushrooms: 125 });
    open(game, "island");
    refused(game, { type: "makeTray", potId: "house" }, "missingFood");
    refused(game, { type: "makeTray", potId: "soup" as PotId }, "notFound");
    refused(game, { type: "makeTray", potId: "toString" as PotId }, "notFound");
    must(game, { type: "makeTray", potId: "mushroom" });
    refused(game, { type: "makeTray", potId: "garden" }, "busy");
    wait(game, 3);
    must(game, { type: "makeTray", potId: "garden" });
    wait(game, 3);
    refused(game, { type: "makeTray", potId: "garden" }, "missingFood");
    expect(game.snapshot().island.trays.map(({ id, potId }) => [id, potId])).toEqual([["tray-1", "mushroom"], ["tray-2", "garden"]]);
    sound(game);
  });

  it("carries three trays, and nothing else beside them", () => {
    const game = gameInShop();
    stock(game, { napaCabbage: 2000 });
    open(game, "island");
    for (let i = 0; i < 4; i++) {
      must(game, { type: "makeTray", potId: "garden" });
      wait(game, 3);
    }
    for (const trayId of ["tray-1", "tray-2", "tray-3"]) must(game, { type: "takeTray", from: "island", trayId });
    refused(game, { type: "takeTray", from: "island", trayId: "tray-4" }, "handsFull");
    refused(game, { type: "take", from: "island", lotId: "gift-1/napaCabbage", grams: 50 }, "handsFull");
    refused(game, { type: "put", to: "island" }, "handsEmpty");
    open(game, "crate");
    refused(game, { type: "putTray", to: "crate", trayId: "tray-1" }, "notFound");
    open(game, "fridge");
    must(game, { type: "putTray", to: "top", trayId: "tray-2" });
    refused(game, { type: "putTray", to: "top", trayId: "tray-2" }, "notFound");
    expect(game.snapshot().fridge.shelves[0].grams).toBe(250);
    must(game, { type: "takeTray", from: "top", trayId: "tray-2" });
    open(game, "bin");
    must(game, { type: "putTray", to: "bin", trayId: "tray-1" });
    expect(game.snapshot().report).toMatchObject({ binnedGrams: 250, carriedGrams: 500 });
    refused(game, { type: "takeTray", from: "bin", trayId: "tray-1" }, "notFound");
    sound(game);
  });

  it("will not take a tray while food is in hand, nor put one where it does not fit", () => {
    const game = gameInShop();
    stock(game, { napaCabbage: 3500 });
    open(game, "island");
    must(game, { type: "makeTray", potId: "garden" });
    wait(game, 3);
    must(game, { type: "take", from: "island", lotId: "gift-1/napaCabbage", grams: 2900 });
    refused(game, { type: "takeTray", from: "island", trayId: "tray-1" }, "handsFull");
    open(game, "fridge");
    must(game, { type: "put", to: "top" });
    pickUp(game, "garden");
    open(game, "fridge");
    refused(game, { type: "putTray", to: "top", trayId: "tray-1" }, "noRoom");
    must(game, { type: "putTray", to: "lower", trayId: "tray-1" });
  });

  it("heats a pot at one press, lifts it at another, and bins one left too long", () => {
    const game = ready(["garden", "garden"]);
    pickUp(game, "garden");
    press(game, "stove", "Heat the pot");
    expect(game.snapshot().stove).toMatchObject({ servings: 7, pots: [{ id: "tray-1", state: "heating" }] });
    expect(game.snapshot().dishes).toEqual({ clean: 7, dirty: 0 });
    // Nothing to lift yet: E opens the stove instead.
    expect(game.snapshot().prompt?.label).toBe("Use stove");
    refused(game, { type: "lift" }, "notReady");
    press(game, "stove", "Lift the pot");
    expect(game.snapshot().dish).toMatchObject({ overdone: false });
    refused(game, { type: "heat" }, "handsEmpty");
    open(game, "bin");
    must(game, { type: "put", to: "bin" });
    expect(game.snapshot().dishes).toEqual({ clean: 7, dirty: 1 });

    pickUp(game, "garden");
    press(game, "stove", "Heat the pot");
    wait(game, 30);
    must(game, { type: "lift" });
    expect(game.snapshot().dish).toMatchObject({ overdone: true });
    open(game, "fridge");
    refused(game, { type: "put", to: "top" }, "noRoom");
    sound(game);
  });

  it("says why a pot cannot be heated, and opens the stove instead", () => {
    const game = ready(["garden", "garden", "garden"]);
    pickUp(game, "garden", "garden", "garden");
    refused(game, { type: "heat" }, "notNow");
    goTo(game, "stove");
    game.kitchen.stove.servings = 0;
    refused(game, { type: "heat" }, "noBroth");
    expect(game.snapshot().prompt?.label).toBe("Use stove");
    game.kitchen.stove.servings = 8;
    game.kitchen.dishes.clean = 0;
    refused(game, { type: "heat" }, "noCleanDishes");
    game.kitchen.dishes.clean = 8;
    must(game, { type: "heat" });
    must(game, { type: "heat" });
    refused(game, { type: "heat" }, "stoveFull");
    refused(game, { type: "lift" }, "handsFull");
  });

  it("will not heat a spoiled tray", () => {
    const game = ready(["house"]);
    pickUp(game, "house");
    wait(game, 300);
    goTo(game, "stove");
    refused(game, { type: "heat" }, "spoiled");
  });

  it("heats the tray the oldest ticket asks for", () => {
    const game = ready(["mushroom", "garden", "garden"]);
    openShop(game);
    pickUp(game, "mushroom", "garden", "garden");
    askNext(game); // garden
    askNext(game); // mushroom
    goTo(game, "stove");
    must(game, { type: "heat" });
    must(game, { type: "heat" });
    expect(game.snapshot().stove.pots.map(({ potId }) => potId)).toEqual(["garden", "mushroom"]);
  });
});

describe("serving", () => {
  it("plays a guest from the door to the clean table in nine presses", () => {
    const game = ready(["garden"]);
    openShop(game);
    const id = askNext(game);
    pickUp(game, "garden");
    press(game, "stove", "Heat the pot");
    press(game, "stove", "Lift the pot");
    press(game, "table", "Serve");
    expect(game.snapshot().guests[0]).toMatchObject({ id, state: "eating", place: null, patienceEnds: null });
    // Nothing to do there while they eat.
    expect(game.snapshot().prompt).toBeNull();
    press(game, "table", "Take payment");
    expect(game.snapshot().cashCents).toBe(4000 + 700);
    refused(game, { type: "collect" }, "notFound");
    expect(guest(game, id).left).toBe("paid");
    press(game, "table", "Clear the table");
    refused(game, { type: "clearTable" }, "notFound");
    expect(game.snapshot()).toMatchObject({ tableDirty: false, dishes: { clean: 7, dirty: 1 } });
    press(game, "sink", "Wash up");
    expect(game.snapshot()).toMatchObject({ dishes: { clean: 8, dirty: 0 }, work: { what: "wash" } });
    wait(game, 1);
    expect(game.snapshot().prompt).toBeNull();
    expect(game.snapshot().result).toMatchObject({ served: 1, lost: {}, soldCents: 700 });
    sound(game);
  });

  it("does not take the wrong pot, and the guest goes on waiting", () => {
    const game = ready(["house", "garden"]);
    openShop(game);
    const id = askNext(game, "house");
    pickUp(game, "house");
    press(game, "stove", "Heat the pot");
    press(game, "stove", "Lift the pot");
    goTo(game, "table");
    refused(game, { type: "interact" }, "wrongPot");
    expect(guest(game, id).servedAt).toBeNull();
    expect(game.snapshot().guests[0]).toMatchObject({ ticket: "house", words: menu.garden.words });
  });

  it("charges for the pot the guest had, whatever the ticket says", () => {
    const game = ready(["garden"]);
    openShop(game);
    askNext(game, "house");
    pickUp(game, "garden");
    press(game, "stove", "Heat the pot");
    press(game, "stove", "Lift the pot");
    press(game, "table", "Serve");
    press(game, "table", "Take payment");
    expect(game.snapshot().cashCents).toBe(4000 + 700);
  });

  it("does not serve an overdone pot, or one with nobody at the table", () => {
    const game = ready(["garden"]);
    openShop(game);
    pickUp(game, "garden");
    press(game, "stove", "Heat the pot");
    press(game, "stove", "Lift the pot");
    goTo(game, "table");
    refused(game, { type: "serve" }, "notFound");
    expect(game.snapshot().prompt).toBeNull();
    askNext(game);
    goTo(game, "table");
    until(game, () => game.snapshot().guests[0].state === "seated");
    game.shopkeeper.dish = { ...game.shopkeeper.dish!, overdone: true };
    refused(game, { type: "serve" }, "spoiled");
  });

  it("turns a guest away, and takes no order twice", () => {
    const game = ready();
    openShop(game);
    const first = askNext(game);
    refused(game, { type: "takeOrder", guestId: first, potId: "garden" }, "notFound");
    refused(game, { type: "turnAway", guestId: first }, "notFound");
    refused(game, { type: "takeOrder", guestId: "nobody", potId: "garden" }, "notFound");
    until(game, () => game.guests.toAsk(game.clock.now) !== undefined);
    open(game, "guests");
    const second = game.guests.toAsk(game.clock.now)!.id;
    refused(game, { type: "takeOrder", guestId: second, potId: "soup" as PotId }, "notFound");
    must(game, { type: "turnAway", guestId: second });
    expect(game.snapshot().result.lost).toEqual({ turnedAway: 1 });
  });

  it("offers nothing where there is nothing to do", () => {
    const game = gameInShop();
    for (const id of ["guests", "table", "sink"] as const) {
      goTo(game, id);
      expect(game.snapshot().prompt).toBeNull();
      refused(game, { type: "interact" }, "nothingHere");
    }
  });

  it("gives the same prompt object for the same offer", () => {
    const game = ready();
    openShop(game);
    pickUp(game, "garden");
    goTo(game, "stove");
    const { prompt } = game.snapshot();
    expect(prompt?.label).toBe("Heat the pot");
    wait(game, 1);
    expect(game.snapshot().prompt).toBe(prompt);
  });
});

describe("the day", () => {
  it("opens the practice day at any time, for two hours, and runs slowly while open", () => {
    const game = ready();
    expect(game.snapshot().shop).toMatchObject({ phase: "morning", practice: true, mayOpen: true });
    openShop(game, 4);
    const { now } = game.clock;
    expect(game.snapshot().shop).toMatchObject({ phase: "open", closesAt: now + 120 });
    for (let i = 0; i < 100; i++) game.tick(0.1);
    expect(game.clock.now).toBe(now + 5);
    refused(game, { type: "openShop", hours: 4 }, "notNow");
    refused(game, { type: "sleep" }, "notNow");
  });

  it("does not open without broth, or for other hours", () => {
    const game = gameInShop();
    open(game, "sign");
    refused(game, { type: "openShop", hours: 4 }, "noBroth");
    refused(game, { type: "openShop", hours: 24 }, "badAmount");
    must(game, { type: "closePanel" });
    refused(game, { type: "openShop", hours: 4 }, "notNow");
  });

  /** Day 2, with its lunch still to come. */
  const secondDay = () => {
    const game = ready();
    openShop(game);
    must(game, { type: "closeShop" });
    must(game, { type: "sleep" });
    expect([game.clock.day, game.clock.minuteOfDay]).toEqual([2, 420]);
    game.kitchen.stove.servings = 8;
    return game;
  };

  it.each([[659, false], [660, true], [840, true], [841, false]])("may open at minute %i of a normal day: %s", (minute, may) => {
    const game = secondDay();
    open(game, "sign");
    wait(game, minute - game.clock.minuteOfDay);
    expect(game.snapshot().shop).toMatchObject({ practice: false, mayOpen: may });
    expect(game.dispatch({ type: "openShop", hours: 4 }).ok).toBe(may);
  });

  it("closes a full lunch at 3 PM and a short one after two hours", () => {
    const at = (minute: number, hours: number) => {
      const game = secondDay();
      open(game, "sign");
      wait(game, minute - game.clock.minuteOfDay);
      must(game, { type: "openShop", hours });
      return game.snapshot().shop.closesAt! - 1440;
    };
    expect([at(660, 4), at(720, 4), at(660, 2), at(830, 2)]).toEqual([900, 900, 780, 900]);
  });

  it("serves those with a ticket after closing, then is closed", () => {
    const game = ready(["garden"]);
    openShop(game);
    askNext(game);
    open(game, "sign");
    must(game, { type: "closeShop" });
    expect(game.snapshot().shop.phase).toBe("closing");
    refused(game, { type: "sleep" }, "notNow");
    pickUp(game, "garden");
    press(game, "stove", "Heat the pot");
    press(game, "stove", "Lift the pot");
    press(game, "table", "Serve");
    press(game, "table", "Take payment");
    wait(game, 1);
    expect(game.snapshot().shop.phase).toBe("closed");
    expect(game.snapshot().result.served).toBe(1);
  });

  it("closes by itself", () => {
    const game = ready();
    openShop(game);
    wait(game, 121);
    until(game, () => game.day.phase === "closed");
    expect(game.snapshot().result).toMatchObject({ served: 0, lost: { notAsked: 3 } });
  });

  it("sleeps to 7 AM: food ages, broth goes, dishes and trays stay", () => {
    const game = ready(["garden", "garden"]);
    pickUp(game, "garden");
    open(game, "fridge");
    must(game, { type: "putTray", to: "top", trayId: "tray-1" });
    must(game, { type: "closePanel" });
    game.kitchen.dishes.use();
    game.kitchen.dishes.bringBack();
    const before = game.clock.now;
    open(game, "sign");
    const start = game.clock.now;
    must(game, { type: "sleep" });
    const { panel, day, minuteOfDay, stove, dishes, fridge, shop, cashCents } = game.snapshot();
    expect({ panel, day, minuteOfDay, cashCents }).toEqual({ panel: null, day: 2, minuteOfDay: 420, cashCents: 4000 });
    expect(stove.servings).toBe(0);
    expect(dishes).toEqual({ clean: 7, dirty: 1 });
    expect(fridge.shelves[0].trays[0].portions[0].wear).toBeGreaterThanOrEqual(1860 - start);
    // No lunch was held, so the practice day is still to come.
    expect(shop).toMatchObject({ phase: "morning", practice: true, closesAt: null });
    expect(before).toBeLessThan(1440);
    sound(game);
  });

  it("brings what was due overnight fresh at 7 AM", () => {
    const game = gameInShop();
    open(game, "orders");
    must(game, { type: "placeOrder", supplierId: "harbour", basket: { "harbour-mushrooms-500g": 1 } });
    open(game, "sign");
    must(game, { type: "sleep" });
    expect(game.snapshot().orders[0].arrivesAt).toBe(1440 + 420);
    open(game, "crate");
    must(game, { type: "receiveOrder", orderId: "order-1" });
    expect(game.snapshot().crate.contents[0].wear).toBeLessThan(300);
  });

  it("leaves what already waits at the door to age overnight", () => {
    const game = gameInShop();
    open(game, "orders");
    must(game, { type: "placeOrder", supplierId: "harbour", basket: { "harbour-mushrooms-500g": 1 } });
    must(game, { type: "waitForDelivery" });
    const arrived = game.clock.now;
    open(game, "sign");
    must(game, { type: "sleep" });
    expect(game.snapshot().orders[0].arrivesAt).toBe(arrived);
  });

  it("begins each day's result anew", () => {
    const game = ready(["garden"]);
    pickUp(game, "garden");
    open(game, "bin");
    must(game, { type: "putTray", to: "bin", trayId: "tray-1" });
    expect(game.snapshot().result).toMatchObject({ binnedGrams: 250, foodCents: 1500 });
    open(game, "sign");
    must(game, { type: "sleep" });
    expect(game.snapshot().result).toEqual({
      served: 0, lost: {}, soldCents: 0, cafeCents: 0, foodCents: 0, orderedCents: 0, teaCents: 0, binnedGrams: 0,
    });
  });

  it("starts a new day for a player who never sleeps, and sends a forgotten guest home unpaid", () => {
    const game = ready(["garden"]);
    openShop(game);
    askNext(game);
    pickUp(game, "garden");
    press(game, "stove", "Heat the pot");
    press(game, "stove", "Lift the pot");
    press(game, "table", "Serve");
    wait(game, 1860 - game.clock.now);
    expect(game.snapshot()).toMatchObject({ day: 2, minuteOfDay: 420, guests: [], tableDirty: true, cashCents: 4000 });
    expect(game.snapshot().shop).toMatchObject({ phase: "morning", practice: false });
  });
});

describe("coming back after two weeks", () => {
  const start: Command = { type: "startNextMorning" };

  it("ends an unfinished lunch without sales or blame, and passes one night", () => {
    const game = ready();
    openShop(game);
    askNext(game);
    must(game, start);
    expect(game.snapshot()).toMatchObject({ day: 2, minuteOfDay: 420, guests: [], cashCents: 4000, panel: null });
  });

  it("keeps a morning that has only just begun", () => {
    const game = gameInShop();
    wait(game, 30);
    must(game, start);
    expect(game.clock.now).toBe(450);
    wait(game, 1);
    must(game, start);
    expect(game.clock.now).toBe(1860);
    must(game, start);
    expect(game.clock.now).toBe(1860);
  });
});

describe("a player with nothing left", () => {
  it("can earn enough next door to cook again, once a day, and only then", () => {
    const game = gameInShop();
    open(game, "sign");
    refused(game, { type: "helpNextDoor" }, "notNow");
    game.cashbook.record({ id: "lost", at: 420, reason: "opening", cents: -3400 });
    expect(game.snapshot().shop.stuck).toBe(false); // $6.00 buys it all from Valley
    game.cashbook.record({ id: "lost-2", at: 420, reason: "opening", cents: -1 });
    expect(game.snapshot().shop.stuck).toBe(true);
    must(game, { type: "helpNextDoor" });
    expect(game.snapshot()).toMatchObject({ minuteOfDay: 900, cashCents: 599 + 2000, shop: { phase: "closed", stuck: false } });
    expect(game.snapshot().result.cafeCents).toBe(2000);
    refused(game, { type: "helpNextDoor" }, "notNow");
    must(game, { type: "sleep" });
    expect(game.snapshot().shop.practice).toBe(true);
    sound(game);
  });

  it("is not stuck while the food is here or on its way", () => {
    const game = gameInShop();
    game.cashbook.record({ id: "lost", at: 420, reason: "opening", cents: -4000 });
    expect(game.snapshot().shop.stuck).toBe(true);
    stock(game, { onions: 500, beefBones: 1000 });
    expect(game.snapshot().shop.stuck).toBe(true);
    stock(game, { napaCabbage: 250 });
    expect(game.snapshot().shop.stuck).toBe(false);
  });

  it("is not stuck with broth on the stove, until the day is over", () => {
    const game = gameInShop();
    game.cashbook.record({ id: "lost", at: 420, reason: "opening", cents: -4000 });
    game.kitchen.stove.servings = 1;
    expect(game.snapshot().shop.stuck).toBe(true); // nothing to put in the pot
    stock(game, { napaCabbage: 250 });
    expect(game.snapshot().shop.stuck).toBe(false);
    game.day.phase = "closed";
    expect(game.snapshot().shop.stuck).toBe(true);
  });
});
