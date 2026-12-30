import { expect, it } from "vitest";
import { brothSteps, potIds, type PotId } from "../content/menu";
import { DISH_SETS } from "../content/service";
import { suppliers } from "../content/suppliers";
import { dice } from "../service/dice";
import { foodBalance } from "../trade/report";
import { foodIds } from "../trade/alerts";
import { welcomes } from "../story/shift";
import type { Command } from "./commands";
import type { Game } from "./game";
import { conditionOf } from "../kitchen/food";
import { gameInShop, openAt, scenes } from "./game.fake";
import { loadGame, saveGame } from "./save";

const PLACES = ["top", "lower", "crate", "bin", "island", "nowhere"] as const;
const AMOUNTS = [1, 50, 200, 500, 2000, 0, -5, 0.5, NaN, 1e9];
const SPOTS = ["fridge", "orders", "crate", "bin", "stove", "book", "island", "sign", "guests", "table", "sink"] as const;

type Luck = ReturnType<typeof dice>;

const has = (game: Game, foodId: string, grams: number) =>
  game.kitchen.island.contents
    .filter((each) => each.lot.foodId === foodId && conditionOf(each) !== "Spoiled")
    .reduce((sum, each) => sum + each.grams, 0) >= grams;

/** Where a player who wants to run a lunch would go now. */
function wayTo(game: Game, { chance }: Luck): (typeof SPOTS)[number] {
  const { hands, trays, dish, guests, tableDirty, stove, recipe, shop, orders, crate, island, now } = game.snapshot();
  const atTable = guests.find(({ place }) => place === null);
  const potUp = stove.pots.some(({ state }) => state !== "heating");
  if (hands) return "island";
  if (dish) return atTable?.state === "seated" && !dish.overdone ? "table" : "bin";
  if (atTable?.state === "done") return "table";
  if (guests.some(({ state }) => state === "atDoor") && chance() < 0.7) return "guests";
  if (trays.length) return stove.servings && stove.pots.length < 2 ? "stove" : "fridge";
  if (tableDirty) return "table";
  if (potUp) return "stove";
  if (game.kitchen.dishes.dirty > 3) return "sink";
  if (!recipe.taughtBy) return "book";
  if (!recipe.learned) return "stove";
  if (!stove.servings && !stove.brothReadyAt && has(game, "onions", 500) && has(game, "beefBones", 1000)) return "stove";
  if (shop.phase === "morning" && stove.servings && shop.mayOpen && island.trays.length) return "sign";
  if (crate.contents.length || orders.some((order) => order.receivedAt === null && order.arrivesAt <= now)) return "crate";
  if (island.contents.length && chance() < 0.6) return "island";
  return shop.phase === "closed" ? "sign" : "orders";
}

/** Something a player might well do now. */
function sensible(game: Game, { chance, pick }: Luck): Command {
  const { hands, trays, dish, island, fridge, guests, orders, recipe } = game.snapshot();
  switch (game.panel) {
    case "guests": {
      const guest = guests.find(({ state }) => state === "atDoor");
      if (!guest) return { type: "closePanel" };
      if (chance() < 0.1) return { type: "turnAway", guestId: guest.id };
      const wants = game.guests.list.find(({ id }) => id === guest.id)!.wants;
      return { type: "takeOrder", guestId: guest.id, potId: chance() < 0.9 ? wants : pick(potIds) };
    }
    case "sign":
      if (game.day.phase === "closed" && chance() < 0.5) return { type: "sleep" };
      if (chance() < 0.1) return pick<Command>([{ type: "closeShop" }, { type: "sleep" }, { type: "helpNextDoor" }]);
      return { type: "openShop", hours: pick([2, 4]) };
    case "stove":
      if (recipe.learned) return chance() < 0.7 ? { type: "cookBroth" } : { type: "closePanel" };
      return { type: "practise", steps: chance() < 0.6 ? brothSteps : pick([[], brothSteps.toReversed()]) };
    case "book":
      return chance() < 0.5 ? { type: "study" } : { type: "studyStock" };
    case "island":
      if (hands) return { type: "put", to: "island" };
      if (island.trays.length && !dish && chance() < 0.4) {
        return { type: "takeTray", from: "island", trayId: pick(island.trays).id };
      }
      return { type: "makeTray", potId: pick(potIds) };
    case "orders": {
      if (chance() < 0.1) return { type: "study" };
      if (chance() < 0.05) return { type: "studyStock" };
      if (chance() < 0.15) return { type: "setAlert", foodId: pick(foodIds), grams: pick([null, 100, 600, 5000]) };
      const { id, offers } = pick(suppliers);
      return { type: "placeOrder", supplierId: id, basket: Object.fromEntries(offers.map((offer) => [offer.id, pick([0, 1, 1])])) };
    }
    case "crate": {
      const order = orders.find(({ receivedAt }) => receivedAt === null);
      if (order && chance() < 0.5) return { type: "receiveOrder", orderId: order.id };
      if (hands) return { type: "closePanel" };
      break;
    }
    case "bin":
      if (trays.length && chance() < 0.3) return { type: "putTray", to: "bin", trayId: pick(trays).id };
      if (dish || chance() < 0.2) return { type: "put", to: "bin" };
      return { type: "closePanel" };
  }
  const shelf = pick(fridge.shelves);
  if (trays.length) return { type: "putTray", to: shelf.id, trayId: pick(trays).id };
  if (hands) return { type: "put", to: shelf.id };
  const places = game.panel === "crate" ? [game.snapshot().crate] : fridge.shelves;
  const here = places.flatMap(({ id, contents }) => contents.map((each) => ({ id, each })));
  if (!here.length) return { type: "closePanel" };
  const { id, each } = pick(here);
  return { type: "take", from: id, lotId: each.lot.id, grams: pick([each.grams, Math.ceil(each.grams / 2)]) };
}

/** Anything at all, most of it nonsense. */
function wild(game: Game, { chance, pick }: Luck): Command {
  // Seldom, for each ends the day.
  if (chance() < 0.03) return pick<Command>([{ type: "sleep" }, { type: "helpNextDoor" }, { type: "startNextMorning" }]);
  const { orders, fridge, crate, island, trays, guests } = game.snapshot();
  const stores = [...fridge.shelves, crate, island];
  const lots = stores.flatMap(({ contents }) => contents.map(({ lot }) => lot.id));
  const trayIds = [...stores.flatMap((each) => each.trays), ...trays].map(({ id }) => id);
  const supplier = pick(suppliers);
  return pick<Command>([
    { type: "take", from: pick(PLACES), lotId: pick([...lots, "no-such-lot"]), grams: pick(AMOUNTS) },
    { type: "take", from: pick(PLACES), lotId: pick([...lots, "no-such-lot"]), grams: pick(AMOUNTS) },
    { type: "put", to: pick(PLACES) },
    { type: "put", to: pick(PLACES) },
    { type: "takeTray", from: pick(PLACES), trayId: pick([...trayIds, "no-such-tray"]) },
    { type: "putTray", to: pick(PLACES), trayId: pick([...trayIds, "no-such-tray"]) },
    { type: "takeTray", from: "island", trayId: pick([...island.trays.map(({ id }) => id), "no-such-tray"]) },
    { type: "placeOrder", supplierId: pick([supplier.id, "nobody"]), basket: { [pick(suppliers[0].offers).id]: pick([0, 1, 2, 100, 1.5]) } },
    { type: "receiveOrder", orderId: pick([...orders.map(({ id }) => id), "order-99"]) },
    { type: "waitForDelivery" },
    { type: "setFridge", targetC: pick([1, 3, 10, 0, 11, 2.5]) },
    { type: "study" },
    { type: "studyStock" },
    { type: "setAlert", foodId: pick(foodIds), grams: pick([null, 0, 100, 2.5, 1e9]) },
    { type: "practise", steps: pick([brothSteps, []]) },
    { type: "cookBroth" },
    { type: "makeTray", potId: pick([...potIds, "soup" as PotId]) },
    { type: "heat" }, { type: "lift" }, { type: "serve" }, { type: "collect" }, { type: "clearTable" }, { type: "wash" },
    { type: "takeOrder", guestId: pick([...guests.map(({ id }) => id), "nobody"]), potId: pick(potIds) },
    { type: "turnAway", guestId: pick([...guests.map(({ id }) => id), "nobody"]) },
    { type: "openShop", hours: pick([2, 4, 0]) }, { type: "closeShop" },
    { type: "closePanel" }, { type: "interact" },
    { type: "walk", goal: pick([{ x: 6, y: 6 }, { x: 0, y: 0 }, { x: 4, y: 3 }, { x: 99, y: 0 }]) },
  ]);
}

/** Walks to a spot, and opens it or does what it offers. */
function visit(game: Game, spot: (typeof SPOTS)[number]): string {
  if (spot !== "table" && spot !== "sink" && spot !== "guests" && spot !== "stove") {
    openAt(game, spot);
    return `${spot} opened`;
  }
  if (game.panel) game.dispatch({ type: "closePanel" });
  game.dispatch({ type: "approach", id: spot });
  for (let i = 0; i < 400 && game.shopkeeper.site?.id !== spot; i++) game.tick(1 / 60);
  const label = game.snapshot().prompt?.label ?? "nothing";
  const reply = game.dispatch({ type: "interact" });
  return `${label} ${reply.ok ? "ok" : reply.reason}`;
}

/** What each run came across, as "command result". */
const seen = new Set<string>();

function check(game: Game): void {
  const after = game.snapshot();
  const { report, fridge, dishes, stove, dish, hands, trays, guests, tableDirty, cashCents } = after;
  // Every set of dishes is clean, dirty, on the stove, in hand, or on the table.
  const eating = guests.filter(({ state }) => state === "eating" || state === "done").length;
  const inUse = stove.pots.length + (dish ? 1 : 0) + eating + (tableDirty ? 1 : 0);
  const inLine = guests.filter(({ place }) => place !== null).length;
  const sales = game.cashbook.entries.filter(({ reason }) => reason === "sale").length;
  const holds = {
    everyGram: foodBalance(report) === 0,
    everyCent:
      report.openingCents - report.spentCents - report.teaCents + report.earnedCents === cashCents &&
      cashCents >= 0,
    everyDish: dishes.clean + dishes.dirty + inUse === DISH_SETS,
    shelves: fridge.shelves.every(({ grams, limitGrams }) => grams <= limitGrams!),
    hands: [hands, trays[0], dish].filter(Boolean).length <= 1 && trays.length <= 3,
    stove: stove.servings >= 0 && stove.pots.length <= 2,
    guests: inLine <= 2 && guests.length - inLine <= 1,
    // Nobody pays twice, or for nothing.
    sales: sales <= game.traysMade,
  };
  if (Object.values(holds).includes(false)) expect(holds).toEqual({});
}

/** Something about the story, right or wrong for the moment. */
function tell(game: Game, { chance, pick }: Luck): Command {
  if (game.story.welcome === "tea" && game.day.inService && chance() < 0.7) {
    return pick<Command>([{ type: "makeTea" }, { type: "pourTea" }, { type: "putTeaAway" }, { type: "interact" }]);
  }
  if (game.story.joined === null && chance() < 0.5) return { type: "beginStory", shopName: pick(["", "Two Pots", "x".repeat(25)]) };
  if (game.story.pages.length && chance() < 0.5) return { type: "readPage", page: game.story.pages[0] };
  if (game.panel === "sign" && chance() < 0.8) return { type: "chooseWelcome", welcome: pick(welcomes) };
  return pick<Command>([
    { type: "beginStory", shopName: pick(["Two Pots", "x".repeat(25)]) },
    { type: "declineStory" },
    { type: "chooseWelcome", welcome: pick(welcomes) },
    { type: "readPage", page: pick(["founding", "waiting"] as const) },
    { type: "makeTea" }, { type: "pourTea" }, { type: "putTeaAway" },
  ]);
}

/** Makes a pot, and pours it for the first who come. */
function teaRound(game: Game) {
  openAt(game, "island");
  const made = game.dispatch({ type: "makeTea" });
  seen.add(`makeTea ${made.ok ? "ok" : made.reason}`);
  while (game.work) game.tick(5);
  game.dispatch({ type: "closePanel" });
  while (game.day.phase === "open" && !game.guests.line(game.clock.now).length) game.tick(2);
  game.dispatch({ type: "approach", id: "guests" });
  for (let i = 0; i < 400 && game.shopkeeper.site?.id !== "guests"; i++) game.tick(1 / 60);
  seen.add(`${game.snapshot().prompt?.label} ${game.dispatch({ type: "interact" }).ok ? "ok" : "refused"}`);
  game.dispatch({ type: "closePanel" });
  openAt(game, "island");
  seen.add(`putTeaAway ${game.dispatch({ type: "putTeaAway" }).ok ? "ok" : "refused"}`);
}

/**
 * A lunch at which tea is all anybody gets. Random moves hold too few of them to
 * take the story far. The broth is a gift: it is not counted in grams.
 */
function quietLunch(game: Game) {
  while (game.work) game.tick(5);
  game.dispatch({ type: "startNextMorning" });
  while (!game.day.mayOpen(game.clock.minuteOfDay)) game.tick(5);
  game.kitchen.stove.load({ ...game.kitchen.stove.save(), servings: 8 });
  openAt(game, "sign");
  expect(game.dispatch({ type: "openShop", hours: 2 })).toEqual({ ok: true });
  // Choosing it needs no luck beyond getting this far.
  if (game.story.welcome === "tea" && game.shopkeeper.emptyHanded && game.cashbook.canAfford(100)) teaRound(game);
  while (game.day.inService) game.tick(5);
}

// The first twelve play without the story, the rest with it.
const SEEDS = Array.from({ length: 24 }, (_, i) => i + 1);

it.each(SEEDS)("loses nothing in 1200 random moves, seed %i", (seed) => {
  const luck = dice(seed);
  // Its own dice, so that the runs without a story stay as they were.
  const tale = seed > 12 ? dice(seed * 101) : null;
  let game = gameInShop(seed);
  // Every other one of those is an older game, which begins in chapter 2.
  if (tale && seed % 2) {
    game.day.practice = false;
    game.dispatch({ type: "beginStory", shopName: "" });
  }
  // $40 never fills a shelf, so every other shopkeeper starts with more.
  if (seed % 2) game.cashbook.record({ id: "gift", at: game.clock.now, reason: "opening", cents: 200_000 });
  for (let i = 0; i < 1200; i++) {
    for (let t = 0; t < 60 && game.work; t++) game.tick(1);
    if (!game.panel || luck.chance() < 0.5) {
      seen.add(visit(game, luck.chance() < 0.75 ? wayTo(game, luck) : luck.pick(SPOTS)));
    }
    if (luck.chance() < 0.3) game.tick(luck.pick([1 / 60, 0.4, 5]));
    check(game);

    const before = JSON.stringify(game.snapshot());
    const command = luck.chance() < 0.8 ? sensible(game, luck) : wild(game, luck);
    const reply = game.dispatch(command);
    seen.add(`${command.type} ${reply.ok ? "ok" : reply.reason}`);
    if (!reply.ok && JSON.stringify(game.snapshot()) !== before) expect(command).toBe("refused without a change");
    check(game);

    if (tale && (tale.chance() < 0.1 || (game.panel === "sign" && tale.chance() < 0.5))) {
      const moment = JSON.stringify(game.snapshot());
      const telling = tell(game, tale);
      const said = game.dispatch(telling);
      seen.add(`${telling.type} ${said.ok ? "ok" : said.reason}`);
      if (!said.ok && JSON.stringify(game.snapshot()) !== moment) expect(telling).toBe("refused without a change");
      check(game);
    }
    if (tale && tale.chance() < 0.006) {
      quietLunch(game);
      check(game);
    }
    if (tale) seen.add(`chapter ${game.story.chapter}`).add(`welcome ${game.story.welcome}`);

    if (luck.chance() < 0.02) {
      // Saved and read back, the game is the same, and goes on the same.
      if (game.panel && !game.work) game.dispatch({ type: "closePanel" });
      const data = JSON.parse(JSON.stringify(saveGame(game)));
      const copy = loadGame(data, scenes)!;
      copy.panel = game.panel;
      for (const each of [game, copy]) for (let t = 0; t < 40; t++) each.tick(0.5);
      expect(copy.snapshot()).toEqual(game.snapshot());
      game = copy;
    }
  }
}, 30_000);

it("came across every result worth meeting", () => {
  for (const wanted of [
    "take ok", "take handsFull", "take badAmount", "take notFound",
    "put ok", "put handsEmpty", "put noRoom", "put notFound",
    "takeTray ok", "takeTray notFound", "takeTray handsFull", "putTray ok", "putTray handsEmpty", "putTray notFound",
    "placeOrder ok", "placeOrder tooExpensive", "placeOrder emptyOrder", "placeOrder badAmount",
    "receiveOrder ok", "receiveOrder notFound", "setFridge ok", "setFridge badAmount",
    "study ok", "studyStock ok", "studyStock notNow", "setAlert ok", "setAlert notNow", "setAlert badAmount",
    "practise ok", "practise badSteps", "cookBroth ok", "cookBroth missingFood", "cookBroth stoveFull",
    "makeTray ok", "makeTray missingFood", "takeOrder ok", "turnAway ok",
    "Heat the pot ok", "Lift the pot ok", "Serve ok", "Take payment ok", "Clear the table ok", "Wash up ok",
    "openShop ok", "openShop noBroth", "closeShop ok", "sleep ok", "helpNextDoor ok", "startNextMorning ok",
    "beginStory ok", "beginStory notNow", "beginStory badAmount", "declineStory ok", "declineStory notNow",
    "chooseWelcome ok", "chooseWelcome notNow", "readPage ok", "readPage notFound",
    "chapter 1", "chapter 2", "chapter 3", "welcome tea", "welcome smallMenu",
    "makeTea ok", "makeTea notNow", "pourTea notNow", "pourTea handsEmpty",
    "putTeaAway ok", "putTeaAway notNow", "Pour tea ok",
  ]) expect([...seen]).toContain(wanted);
});
