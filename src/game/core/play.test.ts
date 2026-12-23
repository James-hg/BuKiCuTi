import { expect, it } from "vitest";
import { suppliers } from "../content/suppliers";
import type { Command } from "./commands";
import type { Game } from "./game";
import { gameInShop, openAt } from "./game.fake";

/** The same run every time for a given seed (mulberry32). */
function dice(seed: number) {
  let state = seed;
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { chance: next, pick: <T>(from: readonly T[]): T => from[Math.floor(next() * from.length)] };
}

const PANELS = ["fridge", "orders", "crate", "bin"] as const;
const PLACES = ["top", "lower", "crate", "bin", "nowhere"] as const;
const AMOUNTS = [1, 50, 200, 500, 2000, 0, -5, 0.5, NaN, 1e9];

function anyCommand(game: Game, { chance, pick }: ReturnType<typeof dice>): Command {
  const { orders, fridge, crate, hands } = game.snapshot();
  // Half the time do something sensible with what is in hand.
  if (hands && chance() < 0.5) return { type: "put", to: pick(PLACES) };
  const portions = [...fridge.shelves, crate].flatMap(({ id, contents }) => contents.map((each) => ({ id, each })));
  const lots = portions.map(({ each }) => each.lot.id);
  const here = portions.filter(({ id }) => (game.panel === "crate") === (id === "crate"));
  if (here.length && chance() < 0.3) {
    const { id, each } = pick(here);
    return { type: "take", from: id, lotId: each.lot.id, grams: pick([each.grams, Math.ceil(each.grams / 2)]) };
  }
  const supplier = pick(suppliers);
  const basket = { [pick(chance() < 0.9 ? supplier.offers : suppliers[0].offers).id]: pick([0, 1, 1, 2, 100, 1.5]) };
  return pick<Command>([
    { type: "take", from: pick(PLACES), lotId: pick([...lots, "no-such-lot"]), grams: pick(AMOUNTS) },
    { type: "take", from: pick(PLACES), lotId: pick([...lots, "no-such-lot"]), grams: pick(AMOUNTS) },
    { type: "put", to: pick(PLACES) },
    { type: "put", to: pick(PLACES) },
    { type: "placeOrder", supplierId: pick([supplier.id, supplier.id, "nobody"]), basket },
    { type: "receiveOrder", orderId: pick([...orders.map(({ id }) => id), "order-99"]) },
    { type: "waitForDelivery" },
    { type: "setFridge", targetC: pick([1, 3, 10, 0, 11, 2.5]) },
    { type: "closePanel" },
    { type: "interact" },
    { type: "walk", goal: pick([{ x: 6, y: 6 }, { x: 0, y: 0 }, { x: 4, y: 3 }, { x: 99, y: 0 }]) },
  ]);
}

/** What each run came across, as "command result". */
const seen = new Set<string>();

it.each([1, 2, 3, 4, 5, 6, 7, 8])("loses nothing in 1500 random moves, seed %i", (seed) => {
  const luck = dice(seed);
  const game = gameInShop();
  // $40 never fills a shelf, so every other shopkeeper starts with more.
  if (seed % 2) game.cashbook.record({ id: "gift", at: game.clock.now, reason: "opening", cents: 200_000 });
  for (let i = 0; i < 1500; i++) {
    if (!game.panel || luck.chance() < 0.25) openAt(game, luck.pick(PANELS));
    if (luck.chance() < 0.3) game.tick(luck.pick([1 / 60, 0.4, 5]));

    const before = JSON.stringify(game.snapshot());
    const command = anyCommand(game, luck);
    const reply = game.dispatch(command);
    const after = game.snapshot();
    seen.add(`${command.type} ${reply.ok ? "ok" : reply.reason}`);
    if (!reply.ok) expect(JSON.stringify(after)).toBe(before);

    const { report, fridge } = after;
    expect(report.storedGrams + report.carriedGrams + report.binnedGrams).toBe(report.receivedGrams);
    expect(report.openingCents - report.spentCents).toBe(report.cashCents);
    expect(after.cashCents).toBeGreaterThanOrEqual(0);
    for (const { grams, limitGrams } of fridge.shelves) expect(grams).toBeLessThanOrEqual(limitGrams!);
  }
});

it("came across every result worth meeting", () => {
  for (const wanted of [
    "take ok", "take handsFull", "take badAmount", "take notFound",
    "put ok", "put handsEmpty", "put noRoom", "put notFound",
    "placeOrder ok", "placeOrder tooExpensive", "placeOrder emptyOrder", "placeOrder badAmount",
    "receiveOrder ok", "receiveOrder notFound", "setFridge ok", "setFridge badAmount",
  ]) expect(seen).toContain(wanted);
});
