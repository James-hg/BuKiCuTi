import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { shop } from "../game/content/scenes";
import type { Command } from "../game/core/commands";
import { Game } from "../game/core/game";
import { openAt } from "../game/core/game.fake";
import { mushrooms } from "../game/kitchen/lot.fake";
import type { Basket } from "../game/trade/quote";
import { checkIn, CratePanel } from "./CratePanel";
import { tray } from "./TrayList.fake";
import { when } from "./format";

// Clicks, double clicks, focus and scrolling need a real page: those are checked
// in a browser.

const must = (game: Game, command: Command) =>
  expect(game.dispatch(command)).toEqual({ ok: true });

/** A new game inside the real shop. */
function inShop(): Game {
  const game = new Game();
  game.shopkeeper.enter(shop, shop.spawn);
  return game;
}

/** Places each basket at the desk, in turn, then closes the sheet. */
function order(game: Game, ...orders: [supplierId: string, basket: Basket][]): void {
  openAt(game, "orders");
  for (const [supplierId, basket] of orders) {
    must(game, { type: "placeOrder", supplierId, basket });
  }
  must(game, { type: "closePanel" });
}

const until = (game: Game, at: number) => {
  while (game.clock.now < at) game.tick(0.5);
};

/** Waits for the order at `index` of the book to reach the door. */
const arrives = (game: Game, index = 0) => until(game, game.orderBook.orders[index].arrivesAt);

const BIG: [string, Basket] = [
  "harbour",
  { "harbour-mushrooms-2kg": 1, "harbour-napa-cabbage-1kg": 1 },
];
const CABBAGE: [string, Basket] = ["harbour", { "harbour-napa-cabbage-1kg": 1 }];
const VALLEY: [string, Basket] = ["valley", { "valley-mushrooms-500g": 1 }];

/** A game with these orders at the door and the crate open. */
function delivered(...orders: [string, Basket][]): Game {
  const game = inShop();
  order(game, ...orders);
  for (const index of orders.keys()) arrives(game, index);
  openAt(game, "crate");
  return game;
}

const render = (game: Game) =>
  renderToStaticMarkup(
    <CratePanel game={game.snapshot()} dispatch={(command) => game.dispatch(command)} />,
  );

/** The words on the sheet, one piece of markup apart from the next. */
const words = (html: string) =>
  html.replaceAll("&#x27;", "'").split(/<[^>]+>/).filter(Boolean);

const checkButtons = (html: string) =>
  [...html.matchAll(/<button[^>]*aria-label="(Check in[^"]*)"[^>]*>(.*?)<\/button>/g)].map(
    ([, label, text]) => [text, label],
  );

const check = (game: Game, orderId: string) =>
  checkIn(game.snapshot(), (command) => game.dispatch(command), orderId);

/** The `data-focus` of the button the page would find for `target`. */
function found(html: string, target: NonNullable<ReturnType<typeof check>>) {
  const prefix = /\^="(.*)"\]/.exec(target.selector)![1];
  return [...html.matchAll(/data-focus="([^"]*)"/g)]
    .map(([, focus]) => focus.replaceAll("&quot;", '"'))
    .filter((focus) => focus.startsWith(prefix))[target.index];
}

const takeOf = (lotId: string) => `take ${JSON.stringify(["crate", lotId])}`;

describe("CratePanel with nothing at the door", () => {
  it("is a sheet called Deliveries, over the crate", () => {
    const game = inShop();
    openAt(game, "crate");
    const html = render(game);
    expect(html).toMatch(/<h2[^>]*>Deliveries<\/h2>/);
    expect(html).toMatch(/<h3[^>]*>Delivery crate<\/h3>/);
    expect(words(html)).toContain("Close");
  });

  it("says where food comes from when there is none, here or coming", () => {
    const game = inShop();
    openAt(game, "crate");
    const html = render(game);
    expect(words(html)).toContain("Nothing here. Order food at the desk.");
    expect(words(html)).toContain("Empty");
    expect(html).not.toContain("At the door");
    expect(checkButtons(html)).toEqual([]);
  });

  it("says when the next delivery comes, the soonest of them", () => {
    const game = inShop();
    order(game, VALLEY, CABBAGE);
    openAt(game, "crate");
    const [valley, harbour] = game.orderBook.orders;
    const html = render(game);
    expect(words(html)).toContain(
      `Next delivery ${when(game.clock.now, harbour.arrivesAt)}.`,
    );
    expect(valley.arrivesAt).toBeGreaterThan(harbour.arrivesAt);
    expect(html).not.toContain("Nothing here");
  });

  it("names the day of a delivery after midnight", () => {
    const game = inShop();
    until(game, 23 * 60);
    order(game, VALLEY);
    openAt(game, "crate");
    expect(render(game)).toMatch(/Next delivery tomorrow, 7:\d\d AM\./);
  });

  it("still says so with food in the crate, and nothing once all have come", () => {
    const game = inShop();
    order(game, CABBAGE, VALLEY);
    arrives(game, 0);
    openAt(game, "crate");
    check(game, "order-1");
    expect(render(game)).toContain("Next delivery");
    arrives(game, 1);
    check(game, "order-2");
    const html = render(game);
    expect(html).not.toContain("Next delivery");
    expect(html).not.toContain("Nothing here");
  });
});

describe("an order at the door", () => {
  it("shows its supplier, when it came, each line, the total and Check in", () => {
    const game = delivered(BIG);
    const [{ arrivesAt }] = game.orderBook.orders;
    const html = render(game);
    const shown = words(html);
    const from = shown.indexOf("At the door");
    expect(shown.slice(from, from + 7)).toEqual([
      "At the door",
      "Riverside Produce",
      "¥17.00",
      `Came ${when(game.clock.now, arrivesAt)}, waiting ${game.clock.now - arrivesAt} min`,
      "Mushrooms, 2 kg",
      "Napa cabbage, 1 kg",
      "Check in",
    ]);
    expect(checkButtons(html)).toEqual([["Check in", "Check in, Riverside Produce, ¥17.00"]]);
    // The button's description says which delivery it is.
    const described = /aria-label="Check in[^"]*" aria-describedby="([^"]*)"/.exec(html)![1];
    expect(html).toContain(`<p id="${described}"`);
    expect(html).not.toContain("Next delivery");
    expect(html).not.toContain("Nothing here");
  });

  it("says nothing of waiting in the minute it comes", () => {
    const game = inShop();
    order(game, CABBAGE);
    openAt(game, "crate");
    arrives(game);
    const [{ arrivesAt }] = game.orderBook.orders;
    expect(game.clock.now).toBe(arrivesAt);
    expect(render(game)).toContain(`Came ${when(game.clock.now, arrivesAt)}<`);
  });

  it.each([
    [35, ", waiting 35 min", "Fresh"],
    [200, ", waiting 3 h 20 min", "Fair"],
    [420, ", waiting 7 h", "Spoiled"],
  ])("left %i minutes says so, and its mushrooms come out %s", (minutes, waited, condition) => {
    const game = delivered(BIG);
    const [{ arrivesAt }] = game.orderBook.orders;
    until(game, arrivesAt + minutes);
    expect(render(game)).toContain(`Came ${when(game.clock.now, arrivesAt)}${waited}<`);
    check(game, "order-1");
    expect(render(game)).toContain(`data-condition="${condition}"`);
    expect(game.kitchen.crate.contents[0].lot.foodId).toBe("mushrooms");
    expect(render(game)).toMatch(
      new RegExp(`Mushrooms<span[^>]*data-condition="${condition}"`),
    );
  });

  it("is listed longest waiting first, whatever order they were placed in", () => {
    const game = delivered(VALLEY, CABBAGE);
    expect(checkButtons(render(game)).map(([, label]) => label)).toEqual([
      "Check in, Riverside Produce, ¥3.00",
      "Check in, Valley Wholesale, ¥3.25",
    ]);
  });

  it("is added below the others when it arrives with the sheet open", () => {
    const game = inShop();
    order(game, CABBAGE, VALLEY);
    arrives(game, 0);
    openAt(game, "crate");
    expect(checkButtons(render(game))).toHaveLength(1);
    arrives(game, 1);
    expect(checkButtons(render(game)).map(([, label]) => label)).toEqual([
      "Check in, Riverside Produce, ¥3.00",
      "Check in, Valley Wholesale, ¥3.25",
    ]);
  });
});

describe("checking in", () => {
  it("puts its lots in the crate, one a line, and goes to the first Take", () => {
    const game = delivered(BIG);
    const target = check(game, "order-1")!;
    const html = render(game);
    expect(game.kitchen.crate.contents.map(({ grams }) => grams)).toEqual([2000, 1000]);
    expect(html.match(/<li/g)).toHaveLength(2);
    expect(checkButtons(html)).toEqual([]);
    expect(found(html, target)).toBe(takeOf("order-1/harbour-mushrooms-2kg"));
  });

  it("goes to the first new lot, past those already in the crate", () => {
    const game = delivered(BIG, VALLEY);
    check(game, "order-1");
    const target = check(game, "order-2")!;
    expect(found(render(game), target)).toBe(takeOf("order-2/valley-mushrooms-500g"));
  });

  it("works on either of two orders", () => {
    const game = delivered(CABBAGE, VALLEY);
    expect(check(game, "order-2")).not.toBeNull();
    expect(checkButtons(render(game))).toEqual([["Check in", "Check in, Riverside Produce, ¥3.00"]]);
    expect(check(game, "order-1")).not.toBeNull();
    expect(checkButtons(render(game))).toEqual([]);
  });

  it("receives an order once", () => {
    const game = delivered(CABBAGE);
    check(game, "order-1");
    const before = game.snapshot();
    expect(check(game, "order-1")).toBeNull();
    expect(game.snapshot()).toEqual(before);
  });

  it("works with another lot in hand, and goes to Put back here", () => {
    const game = delivered(BIG);
    game.shopkeeper.hands = mushrooms(200);
    const target = check(game, "order-1")!;
    const html = render(game);
    expect(found(html, target)).toBe("put crate");
    expect(html).toContain("You are holding another lot. Put it back first.");
    expect(html).not.toContain("data-focus=\"take ");
    expect(html).toMatch(/role="status">Carrying Mushrooms · 200 g · Fresh</);
  });

  it("leaves food that can be taken, and put back", () => {
    const game = delivered(CABBAGE);
    check(game, "order-1");
    const lotId = "order-1/harbour-napa-cabbage-1kg";
    must(game, { type: "take", from: "crate", lotId, grams: 1000 });
    expect(words(render(game))).toContain("Empty");
    must(game, { type: "put", to: "crate" });
    expect(render(game)).toContain(takeOf(lotId).replaceAll('"', "&quot;"));
  });
});

describe("the Check in button", () => {
  type Element = ReactElement<Record<string, unknown>>;
  const elements = (node: unknown): Element[] => {
    if (Array.isArray(node)) return node.flatMap(elements);
    if (!isValidElement(node)) return [];
    const element = node as Element;
    return [element, ...elements(element.props.children)];
  };

  /** The first order's own button, as the sheet would draw it now. */
  function button(game: Game): Element {
    const snapshot = game.snapshot();
    let tree: ReactNode;
    const Probe = () => {
      tree = CratePanel({ game: snapshot, dispatch: (command) => game.dispatch(command) });
      return tree;
    };
    renderToStaticMarkup(<Probe />);
    return elements(tree).find(({ props }) =>
      String(props["aria-label"]).startsWith("Check in"),
    )!;
  }

  /** `detail` counts clicks in a row. */
  const click = (game: Game, detail: number) =>
    (button(game).props.onClick as (event: { detail: number }) => void)({ detail });

  it("checks in on a click, and by keyboard, where no clicks are counted", () => {
    for (const detail of [1, 0]) {
      const game = delivered(CABBAGE);
      click(game, detail);
      expect(game.kitchen.crate.grams).toBe(1000);
    }
  });

  it("ignores the second click of a double click, even on the next order's", () => {
    const game = delivered(CABBAGE, VALLEY);
    click(game, 1);
    // The second order's card has moved up under the pointer.
    click(game, 2);
    expect(game.kitchen.crate.grams).toBe(1000);
    expect(game.orderBook.waiting(game.clock.now)).toHaveLength(1);
  });

  it("does not act again while Enter is held", () => {
    const press = button(delivered(CABBAGE)).props.onKeyDown as (event: object) => void;
    const [first, repeat] = [vi.fn(), vi.fn()];
    press({ key: "Enter", repeat: false, preventDefault: first });
    press({ key: "Enter", repeat: true, preventDefault: repeat });
    expect([first.mock.calls.length, repeat.mock.calls.length]).toEqual([0, 1]);
  });
});

describe("with trays in hand", () => {
  const carrying = (...orders: [string, Basket][]) => {
    const game = delivered(...orders);
    game.shopkeeper.trays = [tray("a", "garden")];
    return game;
  };

  it("takes nothing in, and says so", () => {
    const game = carrying(CABBAGE);
    check(game, "order-1");
    const html = render(game);
    expect(words(html)).toContain("Trays cannot go in the crate. It is for deliveries.");
    expect(words(html)).toContain("Put your trays down before taking loose food.");
    expect(html).not.toContain("data-focus=");
    expect(html).not.toContain("Take all");
  });

  it("goes on to the next order's Check in", () => {
    const game = carrying(CABBAGE, VALLEY);
    expect(check(game, "order-1")).toEqual({ selector: '[aria-label^="Check in"]', index: 0 });
  });
});
