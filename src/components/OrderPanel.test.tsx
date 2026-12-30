import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Game } from "../game/core/game";
import { gameInShop, openAt } from "../game/core/game.fake";
import { stockFridge } from "../game/kitchen/lot.fake";
import { ignoreHeldEnter } from "./keys";
import { emptyForm, OrderPanel, OrderSheet, type OrderForm } from "./OrderPanel";
import { Sheet } from "./Sheet";
import { StatusBar } from "./StatusBar";

// Opening, focus, scroll, Escape and a real double click need a real dialog:
// those are checked in a browser.

const SMALL = "harbour-mushrooms-500g";
const BULK = "harbour-mushrooms-2kg";
const CABBAGE = "harbour-napa-cabbage-1kg";

/** A game with the shopkeeper at the desk and the order sheet open. */
function atDesk(): Game {
  const game = gameInShop();
  openAt(game, "orders");
  return game;
}

/** Lets time run until `minute`. An open panel stays open. */
function until(game: Game, minute: number) {
  while (game.clock.now < minute) game.tick(0.5);
}

const at = (hour: number, minute = 0, day = 1) => (day - 1) * 1440 + hour * 60 + minute;

type Element = ReactElement<Record<string, unknown>>;

/** Every element the sheet made, whichever prop holds it. */
function elements(node: unknown): Element[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!isValidElement(node)) return [];
  const element = node as Element;
  return [element, ...Object.values(element.props).flatMap(elements)];
}

/** The sheet as it stands for `form`, with its own handlers. */
function sheet(game: Game, form: OrderForm = emptyForm("harbour"), openedAt = game.clock.now) {
  const snapshot = game.snapshot();
  let next = form;
  let tree: ReactNode;
  const Probe = () => {
    tree = OrderSheet({
      game: snapshot,
      dispatch: (command) => game.dispatch(command),
      form,
      onForm: (to) => {
        next = to;
      },
      openedAt,
    });
    return tree;
  };
  const html = renderToStaticMarkup(<Probe />);
  const find = (test: (element: Element) => boolean) => elements(tree).find(test)!;
  const button = (name: string) =>
    find(
      ({ type, props }) =>
        type === "button" && (props["aria-label"] === name || props.children === name),
    );
  return {
    html,
    snapshot,
    button,
    /** Clicks a button, and gives the form that leaves. `detail` counts clicks in a row. */
    press(name: string, detail = 1): OrderForm {
      next = form;
      (button(name).props.onClick as (event: { detail: number }) => void)({ detail });
      return next;
    },
    /** Picks a supplier's radio. */
    choose(supplierId: string): OrderForm {
      next = form;
      const radio = find(({ type, props }) => type === "input" && props.value === supplierId);
      (radio.props.onChange as () => void)();
      return next;
    },
    close() {
      (find(({ type }) => type === Sheet).props.onClose as () => void)();
    },
  };
}

/** A form with these packs, filled by pressing plus. */
function filled(game: Game, packs: Record<string, number>, supplierId = "harbour"): OrderForm {
  let form = emptyForm(supplierId);
  for (const [offerId, count] of Object.entries(packs)) {
    for (let i = 0; i < count; i++) {
      const name = NAMES[offerId];
      form = sheet(game, form).press(`One more: ${name}`);
    }
  }
  return form;
}

const NAMES: Record<string, string> = {
  [SMALL]: "Mushrooms, 500 g",
  [BULK]: "Mushrooms, 2 kg",
  [CABBAGE]: "Napa cabbage, 1 kg",
  "valley-mushrooms-2kg": "Mushrooms, 2 kg",
  "valley-napa-cabbage-1kg": "Napa cabbage, 1 kg",
};

/** Orders what is named, and gives the form left behind. */
function order(game: Game, packs: Record<string, number>, supplierId = "harbour"): OrderForm {
  return sheet(game, filled(game, packs, supplierId)).press("Place order");
}

/** The text of each element of one tag, in order. */
const texts = (html: string, tag: string) =>
  [...html.matchAll(new RegExp(`<${tag}(?: [^>]*)?>(.*?)</${tag}>`, "g"))].map(([, inner]) =>
    inner.replace(/<[^>]+>/g, "|").split("|").filter(Boolean),
  );

const sums = (html: string) => texts(html, "dd").flat();
const status = (html: string) => html.match(/<p[^>]*role="status"[^>]*>(.*?)<\/p>/)![1];
const counts = (html: string) => texts(html, "output").flat().map(Number);
/** The supplier and state of each row under "Your orders". */
const rows = (html: string) => {
  const list = html.match(/Your orders<\/h3><ul[^>]*>(.*?)<\/ul>/)?.[1] ?? "";
  return texts(list, "li").map((parts) => [parts[0], parts.at(-1)]);
};
/** What is in the live region for arrivals. */
const spoken = (html: string) => {
  const region = html.match(/<div[^>]*aria-live="polite">(.*?)<\/div>/)![1];
  return texts(region, "p").flat();
};
/** Whether Place order is held back. */
const held = (html: string) => /<button[^>]*aria-disabled="true"[^>]*>Place order/.test(html);

describe("the order sheet", () => {
  const html = sheet(atDesk()).html;

  it("is a sheet named for ordering, which closes the panel", () => {
    const labelledBy = html.match(/<dialog[^>]*aria-labelledby="([^"]+)"/)![1];
    expect(html).toMatch(new RegExp(`<h2 id="${labelledBy}"[^>]*>Order ingredients</h2>`));
    const game = atDesk();
    sheet(game).close();
    expect(game.panel).toBeNull();
  });

  it("offers both suppliers as one choice, the first one taken", () => {
    expect(texts(html, "label")).toEqual([
      ["Riverside Produce", "Fresh · Arrives in 2 h"],
      ["Valley Wholesale", "Standard · Arrives in 8 h"],
    ]);
    const radios = html.match(/<input[^>]*>/g)!;
    expect(radios.map((radio) => radio.includes("checked"))).toEqual([true, false]);
    expect(new Set(radios.map((radio) => radio.match(/name="([^"]+)"/)![1])).size).toBe(1);
  });

  it("holds the stock report in the part that scrolls, after what is coming", () => {
    const at = (text: string) => html.indexOf(text);
    expect(at("Nothing on the way.")).toBeLessThan(at("<details"));
    expect(at("</details>")).toBeLessThan(at("<footer"));
    expect(at("<footer")).toBeLessThan(at("Place order"));
  });

  it("shows each offer's size, price and price per 100 g", () => {
    expect(texts(html, "li")).toEqual([
      ["Mushrooms, 500 g", "¥4.00", "¥0.80 per 100 g", "−", "0", "+"],
      ["Mushrooms, 2 kg", "¥14.00", "¥0.70 per 100 g", "−", "0", "+"],
      ["Napa cabbage, 1 kg", "¥3.00", "¥0.30 per 100 g", "−", "0", "+"],
      ["Sliced beef, 500 g", "¥12.00", "¥2.40 per 100 g", "−", "0", "+"],
      ["Onions, 1 kg", "¥1.50", "¥0.15 per 100 g", "−", "0", "+"],
      ["Beef bones, 1 kg", "¥3.00", "¥0.30 per 100 g", "−", "0", "+"],
    ]);
  });

  it("shows the total, the cash and what would be left", () => {
    expect(texts(html, "dl")[0]).toEqual(["Total", "¥0.00", "Cash", "¥40.00", "Cash left", "¥40.00"]);
  });

  it("has named buttons that submit nothing, act once on a held Enter, and stay focusable", () => {
    const made = sheet(atDesk());
    const buttons = html.match(/<button[^>]*>/g)!;
    // Twelve steppers, the call to the cook, Place order and Close.
    expect(buttons).toHaveLength(15);
    expect(buttons.every((button) => button.includes('type="button"'))).toBe(true);
    expect(html).not.toMatch(/<button[^>]*\sdisabled/);
    const names = Object.values(NAMES).slice(0, 3);
    for (const name of [...names.flatMap((n) => [`One fewer: ${n}`, `One more: ${n}`]), "Place order"]) {
      expect(made.button(name).props.onKeyDown).toBe(ignoreHeldEnter);
    }
  });

  it("opens with an empty basket, nothing on the way and nothing to say", () => {
    const panel = renderToStaticMarkup(
      <OrderPanel game={atDesk().snapshot()} dispatch={() => ({ ok: true })} />,
    );
    expect(counts(panel)).toEqual([0, 0, 0, 0, 0, 0]);
    expect(panel).toContain("Nothing on the way.");
    expect(spoken(panel)).toEqual([]);
  });
});

describe("placing an order", () => {
  it("sends nothing from an empty basket, and says what to do", () => {
    const game = atDesk();
    const made = sheet(game);
    expect(status(made.html)).toBe("Add packs to place an order.");
    expect(held(made.html)).toBe(true);
    const reason = made.html.match(/<button[^>]*aria-describedby="([^"]+)"[^>]*>Place order/)![1];
    expect(made.html).toMatch(new RegExp(`<p id="${reason}"[^>]*role="status">Add packs`));
    const after = made.press("Place order");
    expect(after).toEqual(emptyForm("harbour"));
    expect(game.snapshot().orders).toEqual([]);
  });

  it("allows a total equal to the cash, leaving nothing", () => {
    const game = atDesk();
    const form = filled(game, { [SMALL]: 10 });
    const made = sheet(game, form);
    expect(sums(made.html)).toEqual(["¥40.00", "¥40.00", "¥0.00"]);
    expect([status(made.html), held(made.html)]).toEqual(["", false]);
    made.press("Place order");
    expect(game.snapshot().cashCents).toBe(0);
  });

  it("says what one cent over is short by, and sends nothing", () => {
    const game = atDesk();
    game.cashbook.record({ id: "spent", at: game.clock.now, reason: "order", cents: -3601 });
    const form = filled(game, { [SMALL]: 1 });
    const made = sheet(game, form);
    expect(sums(made.html)).toEqual(["¥4.00", "¥3.99", "-¥0.01"]);
    expect([status(made.html), held(made.html)]).toEqual(["¥0.01 more than you have", true]);
    expect(made.press("Place order")).toBe(form);
    expect(game.snapshot().orders).toEqual([]);
  });

  it("takes the cash from the bar and the sheet in one redraw, and empties the basket", () => {
    const game = atDesk();
    until(game, at(7, 5));
    const form = filled(game, { [BULK]: 1, [CABBAGE]: 1 });
    const after = sheet(game, form).press("Place order");
    // One snapshot, drawn by both.
    const made = sheet(game, after);
    const bar = renderToStaticMarkup(<StatusBar game={made.snapshot} />);
    expect(texts(bar, "p").flat()).toContain("¥23.00");
    expect(sums(made.html)).toEqual(["¥0.00", "¥23.00", "¥23.00"]);
    expect(counts(made.html)).toEqual([0, 0, 0, 0, 0, 0]);
    expect(status(made.html)).toBe("Order placed. Riverside Produce arrives 9:05 AM.");
    expect(rows(made.html)).toEqual([["Riverside Produce", "Arrives 9:05 AM"]]);
    // Up to the report, which has rows of its own.
    expect(texts(made.html.split("<details")[0], "li").at(-1)).toEqual([
      "Riverside Produce",
      "¥17.00",
      "Mushrooms, 2 kg · Napa cabbage, 1 kg",
      "Arrives 9:05 AM",
    ]);
    // Pressing again sends nothing, and the words stay.
    expect(made.press("Place order")).toBe(after);
    expect(game.snapshot().orders).toHaveLength(1);
  });

  it("keeps the basket and says so when the game refuses", () => {
    const game = atDesk();
    const form = filled(game, { [BULK]: 1 });
    const made = sheet(game, form);
    // Shut behind the sheet's back.
    game.dispatch({ type: "closePanel" });
    const after = made.press("Place order");
    expect(after.basket).toEqual(form.basket);
    expect(status(sheet(game, after).html)).toBe("The order was not placed.");
    expect(counts(sheet(game, after).html)).toEqual([0, 1, 0, 0, 0, 0]);
    expect(game.snapshot().orders).toEqual([]);
    expect(game.snapshot().cashCents).toBe(4000);
    // The words go once the basket changes.
    const changed = sheet(game, after).press("One more: Mushrooms, 2 kg");
    expect(status(sheet(game, changed).html)).toBe("");
  });

  it("ignores the second click of a double click", () => {
    const game = atDesk();
    const form = filled(game, { [SMALL]: 1 });
    expect(sheet(game, form).press("Place order", 2)).toBe(form);
    expect(game.snapshot().orders).toEqual([]);
    sheet(game, form).press("Place order", 1);
    expect(game.snapshot().orders).toHaveLength(1);
  });

  it("charges again, with a row of its own, when the same order is placed on purpose", () => {
    const game = atDesk();
    order(game, { [SMALL]: 1 });
    order(game, { [SMALL]: 1 });
    const { snapshot, html } = sheet(game);
    expect(snapshot.cashCents).toBe(3200);
    expect(rows(html)).toHaveLength(2);
  });

  it("starts the basket again for another supplier", () => {
    const game = atDesk();
    const made = sheet(game, filled(game, { [SMALL]: 2 }));
    const after = made.choose("valley");
    expect(after).toEqual(emptyForm("valley"));
    const valley = sheet(game, after).html;
    expect(counts(valley)).toEqual([0, 0, 0, 0, 0, 0]);
    expect(valley).toContain("¥3.25");
  });

  it("keeps the supplier and basket while time passes and an order arrives", () => {
    const game = atDesk();
    order(game, { [SMALL]: 1 });
    const form = filled(game, { "valley-napa-cabbage-1kg": 3 }, "valley");
    until(game, at(12));
    const { html } = sheet(game, form);
    expect(counts(html)).toEqual([0, 0, 3, 0, 0, 0]);
    expect(html).toMatch(/<input[^>]*checked=""[^>]*value="valley"|<input[^>]*value="valley"[^>]*checked=""/);
    expect(sums(html)).toEqual(["¥7.20", "¥36.00", "¥28.80"]);
  });

  it("stops plus at the most in one order, and says why", () => {
    const game = atDesk();
    const form = filled(game, { [SMALL]: 99 });
    const made = sheet(game, form);
    const more = made.button("One more: Mushrooms, 500 g").props;
    expect(more["aria-disabled"]).toBe(true);
    expect(made.html).toMatch(
      new RegExp(`<p id="${more["aria-describedby"]}"[^>]*>That is the most in one order.</p>`),
    );
    expect(made.press("One more: Mushrooms, 500 g")).toBe(form);
    expect(sums(made.html)[0]).toBe("¥396.00");
    expect(status(made.html)).toBe("¥356.00 more than you have");
    expect(held(made.html)).toBe(true);
  });

  it("stops minus at nothing", () => {
    const game = atDesk();
    const made = sheet(game);
    expect(made.button("One fewer: Mushrooms, 500 g").props["aria-disabled"]).toBe(true);
    expect(made.press("One fewer: Mushrooms, 500 g")).toEqual(emptyForm("harbour"));
    const one = sheet(game, made.press("One more: Mushrooms, 500 g"));
    expect(one.button("One fewer: Mushrooms, 500 g").props["aria-disabled"]).toBe(false);
    expect(counts(sheet(game, one.press("One fewer: Mushrooms, 500 g")).html)).toEqual([0, 0, 0, 0, 0, 0]);
  });
});

describe("calling the cook from the order sheet", () => {
  const call = (game: Game) => expect(game.dispatch({ type: "study" })).toEqual({ ok: true });

  it("sits below what is coming and above the stock report", () => {
    const { html } = sheet(atDesk());
    const at = (text: string) => html.indexOf(text);
    expect(at("Nothing on the way.")).toBeLessThan(at("Call Auntie Luo"));
    expect(at("Call Auntie Luo")).toBeLessThan(at("<details"));
  });

  it("leaves a filled basket and its supplier as they were, during the call and after", () => {
    const game = atDesk();
    const form = filled(game, { "valley-napa-cabbage-1kg": 3 }, "valley");
    call(game);
    expect(counts(sheet(game, form).html)).toEqual([0, 0, 3, 0, 0, 0]);
    while (game.work) game.tick(0.5);
    const { html } = sheet(game, form);
    expect(counts(html)).toEqual([0, 0, 3, 0, 0, 0]);
    expect(sums(html)).toEqual(["¥7.20", "¥40.00", "¥32.80"]);
    expect(status(html)).toBe("");
    expect(held(html)).toBe(false);
  });

  it("changes nothing on the sheet while the call lasts, and says why", () => {
    const game = atDesk();
    const form = filled(game, { [SMALL]: 1 });
    call(game);
    const made = sheet(game, form);
    expect(held(made.html)).toBe(true);
    expect(status(made.html)).toBe("You can order once the telephone call is over.");
    expect(made.press("Place order")).toBe(form);
    expect(made.press("One more: Mushrooms, 500 g")).toBe(form);
    expect(made.press("One fewer: Mushrooms, 500 g")).toBe(form);
    expect(made.choose("valley")).toBe(form);
    expect(made.button("One more: Mushrooms, 500 g").props["aria-disabled"]).toBe(true);
    expect(made.html).not.toContain("That is the most in one order.");
    expect(game.snapshot().orders).toEqual([]);
  });
});

describe("what is coming", () => {
  it("says nothing is on the way before any order", () => {
    const { html } = sheet(atDesk());
    expect(html).toContain("Nothing on the way.");
    expect(rows(html)).toEqual([]);
  });

  it("names the day of an order that comes after midnight", () => {
    const game = atDesk();
    until(game, at(23));
    const after = order(game, { [SMALL]: 1 });
    const made = sheet(game, after);
    expect(status(made.html)).toBe("Order placed. Riverside Produce arrives tomorrow, 1:00 AM.");
    expect(rows(made.html)).toEqual([["Riverside Produce", "Arrives tomorrow, 1:00 AM"]]);
    // The words of the order stay as they were on the other side of midnight.
    until(game, at(0, 10, 2));
    const later = sheet(game, after).html;
    expect(status(later)).toBe(status(made.html));
    expect(rows(later)).toEqual([["Riverside Produce", "Arrives 1:00 AM"]]);
  });

  it("shows an arrival at the door, and says it once", () => {
    const game = atDesk();
    const openedAt = game.clock.now;
    until(game, at(7, 5));
    order(game, { [SMALL]: 1 });
    const before = sheet(game, undefined, openedAt).html;
    expect(rows(before)).toEqual([["Riverside Produce", "Arrives 9:05 AM"]]);
    expect(spoken(before)).toEqual([]);

    const said = ["Riverside Produce: at the door since 9:05 AM."];
    until(game, at(9, 5));
    const there = sheet(game, undefined, openedAt).html;
    expect(rows(there)).toEqual([["Riverside Produce", "At the door since 9:05 AM"]]);
    expect(spoken(there)).toEqual(said);

    // Never worded anew, so never said again: not even once the day has turned.
    until(game, at(0, 1, 2));
    const tomorrow = sheet(game, undefined, openedAt).html;
    expect(rows(tomorrow)).toEqual([["Riverside Produce", "At the door since yesterday, 9:05 AM"]]);
    expect(spoken(tomorrow)).toEqual(said);
  });

  it("does not announce what was at the door before the sheet opened", () => {
    const game = atDesk();
    order(game, { [SMALL]: 1 });
    until(game, at(10));
    const { html } = sheet(game);
    expect(rows(html)[0][1]).toMatch(/^At the door since/);
    expect(spoken(html)).toEqual([]);
  });

  it("lists those on the way, soonest first, then those at the door", () => {
    const game = atDesk();
    order(game, { "valley-napa-cabbage-1kg": 1 }, "valley");
    order(game, { [SMALL]: 1 });
    const who = () => rows(sheet(game).html).map(([name]) => name);
    expect(who()).toEqual(["Riverside Produce", "Valley Wholesale"]);
    until(game, game.clock.now + 130);
    expect(who()).toEqual(["Valley Wholesale", "Riverside Produce"]);
    expect(rows(sheet(game).html).map(([, state]) => state!.split(" ")[0])).toEqual(["Arrives", "At"]);
  });

  it("drops an order once it is checked in", () => {
    const game = atDesk();
    order(game, { [SMALL]: 1 });
    game.dispatch({ type: "waitForDelivery" });
    openAt(game, "crate");
    expect(game.dispatch({ type: "receiveOrder", orderId: "order-1" })).toEqual({ ok: true });
    openAt(game, "orders");
    expect(sheet(game).html).toContain("Nothing on the way.");
  });

  it("keeps orders, and no unsent basket, after closing and after leaving the shop", () => {
    const game = atDesk();
    order(game, { [SMALL]: 1 });
    const goThrough = (id: "exit" | "entry") => {
      game.dispatch({ type: "approach", id });
      for (let i = 0; i < 600 && game.snapshot().prompt?.id !== id; i++) game.tick(1 / 60);
      expect(game.dispatch({ type: "interact" })).toEqual({ ok: true });
      game.dispatch({ type: "arrive" });
    };
    game.dispatch({ type: "closePanel" });
    goThrough("exit");
    expect(game.snapshot().scene).toBe("street");
    goThrough("entry");
    openAt(game, "orders");
    const panel = renderToStaticMarkup(
      <OrderPanel game={game.snapshot()} dispatch={(command) => game.dispatch(command)} />,
    );
    expect(rows(panel)).toHaveLength(1);
    expect(counts(panel)).toEqual([0, 0, 0, 0, 0, 0]);
  });

  it("orders with food in hand, which stays there", () => {
    const game = gameInShop();
    stockFridge(game.kitchen);
    openAt(game, "fridge");
    expect(
      game.dispatch({ type: "take", from: "top", lotId: "mushroom-01", grams: 200 }),
    ).toEqual({ ok: true });
    openAt(game, "orders");
    order(game, { [SMALL]: 1 });
    const { snapshot } = sheet(game);
    expect(snapshot.orders).toHaveLength(1);
    expect(snapshot.hands).toMatchObject({ grams: 200, lot: { id: "mushroom-01" } });
  });
});

describe("low stock on the order sheet", () => {
  /** On the second morning, taught by the telephone, with a level set. */
  function low(): Game {
    const game = atDesk();
    openAt(game, "sign");
    game.dispatch({ type: "sleep" });
    openAt(game, "orders");
    game.dispatch({ type: "studyStock" });
    while (game.work) game.tick(0.5);
    game.dispatch({ type: "setAlert", foodId: "mushrooms", grams: 300 });
    return game;
  }

  it("marks the food beside each pack that buys it, until enough is coming", () => {
    const game = low();
    const offers = (html: string) => texts(html.split("Your orders")[0], "li").map((parts) => parts.includes("Running low"));
    expect(offers(sheet(game).html)).toEqual([true, true, false, false, false, false]);
    order(game, { [SMALL]: 1 });
    expect(offers(sheet(game).html)).toEqual([false, false, false, false, false, false]);
  });

  it("has the alerts after what is coming and above the stock report", () => {
    const { html } = sheet(low());
    const at = (text: string) => html.indexOf(text);
    expect(at("Nothing on the way.")).toBeLessThan(at("Low stock alerts"));
    expect(at("Low stock alerts")).toBeLessThan(at("Stock and cash"));
  });

  it("shows nothing of it on day 1", () => {
    const { html } = sheet(atDesk());
    expect(html).not.toContain("Riverside Produce said");
    expect(html).not.toContain("Call Harbour");
    expect(html).not.toContain("Low stock");
  });
});
