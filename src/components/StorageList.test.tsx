import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { addStarterStock } from "../game/content/starterStock";
import type { Command } from "../game/core/commands";
import type { Game } from "../game/core/game";
import { gameInShop, openAt } from "../game/core/game.fake";
import { mushrooms } from "../game/kitchen/lot.fake";
import { FridgePanel } from "./FridgePanel";
import {
  moveFood,
  shortOfRoom,
  startingGrams,
  steppedGrams,
  StorageList,
} from "./StorageList";

// The amount row, focus and clicks need a real page: those are checked in a
// browser.

/** A game with the fridge open on the starter stock. */
function open(): Game {
  const game = gameInShop();
  addStarterStock(game.kitchen);
  openAt(game, "fridge");
  return game;
}

const render = (game: Game) =>
  renderToStaticMarkup(
    <FridgePanel game={game.snapshot()} dispatch={(command) => game.dispatch(command)} />,
  );

const takeTop = (grams: number): Extract<Command, { type: "take" }> => ({
  type: "take",
  from: "top",
  lotId: "mushroom-01",
  grams,
});

describe("moving food", () => {
  /** Asks for a move as the sheet does, against the snapshot on screen. */
  const move = (game: Game, command: Parameters<typeof moveFood>[2]) =>
    moveFood(game.snapshot(), (asked) => game.dispatch(asked), command);

  /** True if a button in `html` carries this focus name. */
  const hasButton = (html: string, focus: string) =>
    html.includes(`data-focus="${focus.replaceAll('"', "&quot;")}"`);

  it("after a take, goes to that shelf's Put back here", () => {
    const game = open();
    const next = move(game, takeTop(200))!;
    expect(next).toEqual({ focus: "put top", said: "" });
    expect(game.snapshot().hands?.grams).toBe(200);
    expect(hasButton(render(game), next.focus)).toBe(true);
  });

  it("after a put, goes to the lot's Take button there and says what moved", () => {
    const game = open();
    move(game, takeTop(200));
    const next = move(game, { type: "put", to: "lower" })!;
    expect(next.said).toBe("Put 200 g of Mushrooms on Lower shelf");
    expect(game.snapshot().hands).toBeNull();
    expect(hasButton(render(game), next.focus)).toBe(true);
    expect(next.focus).toContain("lower");
  });

  it.each([
    ["too much taken", takeTop(501)],
    ["a lot that is not there", { ...takeTop(50), lotId: "tofu-01" }],
    ["a put with empty hands", { type: "put", to: "top" } as const],
  ])("plans nothing and changes nothing after %s", (_, command) => {
    const game = open();
    const [before, html] = [game.snapshot(), render(game)];
    expect(move(game, command)).toBeNull();
    expect(game.snapshot()).toEqual(before);
    expect(render(game)).toBe(html);
  });
});

describe("the amount to take", () => {
  it.each([
    [500, 200],
    [200, 200],
    [130, 130],
    [30, 30],
  ])("from %i g starts at %i g", (left, grams) => {
    expect(startingGrams(left)).toBe(grams);
  });

  it.each<[number, -1 | 1, number, number]>([
    [200, 1, 500, 250],
    [200, -1, 500, 150],
    [500, 1, 500, 500],
    [50, -1, 500, 50],
    [300, 1, 330, 330],
    [80, -1, 330, 50],
    [30, -1, 30, 30],
    [30, 1, 30, 30],
  ])("from %i g, a press of %i with %i g left gives %i g", (grams, by, left, next) => {
    expect(steppedGrams(grams, by, left)).toBe(next);
  });
});

/** A sheet's memory with this amount row open. */
const memory = (picking: { row: string; grams: number } | null = null) => ({
  picking,
  setPicking: () => {},
  putAway: "",
  setPutAway: () => {},
});

/** One place's list as a sheet draws it, with the row of `lotId` open at `grams`. */
function list(game: Game, id: string, open?: { lotId: string; grams: number }) {
  const snapshot = game.snapshot();
  const storage = [...snapshot.fridge.shelves, snapshot.crate].find(
    (place) => place.id === id,
  )!;
  return renderToStaticMarkup(
    <StorageList
      game={snapshot}
      dispatch={(command) => game.dispatch(command)}
      storage={storage}
      memory={memory(
        open ? { row: JSON.stringify([id, open.lotId]), grams: open.grams } : null,
      )}
    />,
  );
}

/** A game with bare shelves and the fridge open. */
function bare(): Game {
  const game = gameInShop();
  openAt(game, "fridge");
  return game;
}

const top = (game: Game) => game.kitchen.fridge.shelves[0];

/** The opening tag of the first button whose name or text matches. */
const button = (html: string, name: string) =>
  [...html.matchAll(/(<button[^>]*>)(.*?)<\/button>/g)].find(
    ([, tag, text]) => tag.includes(`aria-label="${name}"`) || text === name,
  )![1];

/** The text of the element with this id. */
const textOf = (html: string, id: string) =>
  html.match(new RegExp(`id="${id}"[^>]*>([^<]*)<`))![1];

const describedBy = (html: string, tag: string) =>
  tag
    .match(/aria-describedby="([^"]+)"/)![1]
    .split(" ")
    .map((id) => textOf(html, id));

describe("the open amount row", () => {
  const rowAt = (lot: number, grams: number) => {
    const game = bare();
    top(game).add(mushrooms(lot));
    const html = list(game, "top", { lotId: "lot-1", grams });
    return {
      html,
      less: button(html, "50 g less"),
      more: button(html, "50 g more"),
    };
  };

  it("names no limit in between", () => {
    const { html, less, more } = rowAt(500, 200);
    expect(less).toContain('aria-disabled="false"');
    expect(more).toContain('aria-disabled="false"');
    expect(html).not.toContain("All there is");
    expect(html).not.toContain("Smallest amount");
  });

  it.each([
    [500, 500, "more", "All there is"],
    [500, 50, "less", "Smallest amount"],
  ] as const)("of %i g at %i g spends %s, which stays in reach and says why", (lot, grams, spent, words) => {
    const row = rowAt(lot, grams);
    expect(row[spent]).toContain('aria-disabled="true"');
    expect(row[spent]).not.toMatch(/\sdisabled/);
    expect(describedBy(row.html, row[spent])).toEqual([words]);
    expect(row[spent === "more" ? "less" : "more"]).toContain('aria-disabled="false"');
  });

  it.each([
    [130, "Take 130 g"],
    [30, "Take 30 g"],
  ])("of %i g offers all that is left, and spends both", (lot, offer) => {
    const { html, less, more } = rowAt(lot, startingGrams(lot));
    expect(html).toContain(`>${offer}</button>`);
    expect(more).toContain('aria-disabled="true"');
    expect(describedBy(html, more)).toEqual(["All there is"]);
    expect(less).toContain(`aria-disabled="${lot <= 50}"`);
  });

  it("keeps its amount as the lot turns fair", () => {
    const game = bare();
    top(game).add(mushrooms(500, 1999));
    const open = { lotId: "lot-1", grams: 300 };
    const before = list(game, "top", open);
    expect(before).toContain(">Fresh<");
    game.tick(0.5);
    expect(list(game, "top", open)).toBe(before.replaceAll("Fresh", "Fair"));
  });
});

describe("how a lot is doing", () => {
  it.each([
    [1999, "Fresh"],
    [2000, "Fair"],
    [3999, "Fair"],
    [4000, "Spoiled"],
  ])("at %i wear is %s, in words that its buttons carry", (wear, condition) => {
    const game = bare();
    top(game).add(mushrooms(500, wear));
    const html = list(game, "top");
    expect(html).toMatch(new RegExp(`data-condition="${condition}">${condition}<`));
    const origin = "Harbour Produce, 9:00 AM · 500 g for $4.00";
    for (const name of ["Take Mushrooms, 500 g, from Top shelf", "Take all of Mushrooms, 500 g, from Top shelf"]) {
      expect(describedBy(html, button(html, name))).toEqual([condition, origin]);
    }
  });

  it("takes the worse condition when the lot joins an older part of itself", () => {
    const game = bare();
    top(game).add(mushrooms(200, 2000));
    game.shopkeeper.hands = mushrooms(300, 0);
    moveFood(game.snapshot(), (command) => game.dispatch(command), { type: "put", to: "top" });
    const html = list(game, "top");
    expect(html.match(/<li /g)).toHaveLength(1);
    expect(html).toContain(">500 g<");
    expect(html).toContain(">Fair<");
    expect(html).not.toContain(">Fresh<");
  });
});

it("tells apart four small packs and one big one from the same order", () => {
  const game = gameInShop();
  openAt(game, "orders");
  game.dispatch({
    type: "placeOrder",
    supplierId: "harbour",
    basket: { "harbour-mushrooms-500g": 4, "harbour-mushrooms-2kg": 1 },
  });
  game.dispatch({ type: "waitForDelivery" });
  openAt(game, "crate");
  game.dispatch({ type: "receiveOrder", orderId: "order-1" });
  const html = list(game, "crate");
  const origins = [...html.matchAll(/id="[^"]*-origin"[^>]*>([^<]*)</g)];
  expect(origins.map(([, text]) => text)).toEqual([
    "Harbour Produce, 9:01 AM · 2 kg for $16.00",
    "Harbour Produce, 9:01 AM · 2 kg for $14.00",
  ]);
});

describe("Take all", () => {
  it("moves the whole lot, and leaves the shelf to take it back", () => {
    const game = bare();
    top(game).add(mushrooms(2000));
    const next = moveFood(game.snapshot(), (command) => game.dispatch(command), {
      type: "take",
      from: "top",
      lotId: "lot-1",
      grams: 2000,
    });
    expect(next).toEqual({ focus: "put top", said: "" });
    expect(game.snapshot().hands?.grams).toBe(2000);
    const html = list(game, "top");
    expect(html).toContain(">Empty<");
    expect(html).toContain('data-focus="put top"');
  });
});

describe("pressing Take all", () => {
  type Element = ReactElement<Record<string, unknown>>;
  const elements = (node: unknown): Element[] => {
    if (Array.isArray(node)) return node.flatMap(elements);
    if (!isValidElement(node)) return [];
    const element = node as Element;
    return [element, ...elements(element.props.children)];
  };

  /** Clicks the top shelf's own button. `detail` counts clicks in a row. */
  function press(game: Game, detail: number) {
    const snapshot = game.snapshot();
    let tree: ReactNode;
    const Probe = () => {
      tree = StorageList({
        game: snapshot,
        dispatch: (command) => game.dispatch(command),
        storage: snapshot.fridge.shelves[0],
      });
      return tree;
    };
    renderToStaticMarkup(<Probe />);
    const name = "Take all of Mushrooms, 500 g, from Top shelf";
    const button = elements(tree).find(({ props }) => props["aria-label"] === name)!;
    (button.props.onClick as (event: { detail: number }) => void)({ detail });
  }

  it("asks for every gram, not the first amount offered", () => {
    const game = open();
    press(game, 1);
    expect(game.snapshot().hands?.grams).toBe(500);
  });

  it("ignores the second click of a double click", () => {
    const game = open();
    press(game, 2);
    expect(game.snapshot().hands).toBeNull();
  });
});

describe("a shelf's limit", () => {
  /** 500 g in hand, and the top shelf already holding `held` of another lot. */
  function holding(held: number): Game {
    const game = bare();
    top(game).add(mushrooms(held, 0, { id: "other" }));
    game.shopkeeper.hands = mushrooms(500);
    return game;
  }

  const put = (game: Game, to: string) => {
    const dispatch = vi.fn((command: Command) => game.dispatch(command));
    const next = moveFood(game.snapshot(), dispatch, { type: "put", to });
    return { next, dispatch };
  };

  it("takes food that fills it exactly", () => {
    const game = holding(2500);
    expect(button(list(game, "top"), "Put back here, Top shelf")).toContain('aria-disabled="false"');
    expect(put(game, "top").next).not.toBeNull();
    expect(list(game, "top")).toContain(">3 kg of 3 kg<");
  });

  it("says what is short, and does not send food one gram too many", () => {
    const game = holding(2501);
    const html = list(game, "top");
    const back = button(html, "Put back here, Top shelf");
    expect(back).toContain('aria-disabled="true"');
    expect(back).not.toMatch(/\sdisabled/);
    expect(describedBy(html, back)).toEqual(["Needs 500 g, 499 g free."]);
    const { next, dispatch } = put(game, "top");
    expect(next).toBeNull();
    expect(dispatch).not.toHaveBeenCalled();
    expect(game.snapshot().hands?.grams).toBe(500);
  });

  it("leaves the other shelf to take the food", () => {
    const game = holding(2501);
    expect(button(list(game, "lower"), "Put back here, Lower shelf")).toContain('aria-disabled="false"');
    expect(put(game, "lower").next?.said).toBe("Put 500 g of Mushrooms on Lower shelf");
  });

  it("is judged as the game judges it", () => {
    const shelf = { id: "top", name: "Top shelf", grams: 2501, limitGrams: 3000, contents: [] };
    expect(shortOfRoom(shelf, mushrooms(499))).toBeNull();
    expect(shortOfRoom(shelf, mushrooms(500))).toBe("Needs 500 g, 499 g free.");
    expect(shortOfRoom({ ...shelf, limitGrams: null }, mushrooms(5000))).toBeNull();
  });
});

describe("a list by itself, as the delivery crate is", () => {
  const crate = () => {
    const game = gameInShop();
    openAt(game, "crate");
    game.kitchen.crate.add(mushrooms(500));
    return game;
  };
  const alone = (game: Game) =>
    renderToStaticMarkup(
      <StorageList
        game={game.snapshot()}
        dispatch={(command) => game.dispatch(command)}
        storage={game.snapshot().crate}
      />,
    );

  it("shows what it holds, with no limit to fill", () => {
    const html = alone(crate());
    expect(html).toContain(">Delivery crate<");
    expect(html).toMatch(/<\/h3><p[^>]*>500 g<\/p>/);
    expect(html).not.toContain(" of 3 kg");
  });

  it("says only Empty when it holds nothing", () => {
    const game = gameInShop();
    openAt(game, "crate");
    expect(alone(game)).toMatch(/<\/h3><p[^>]*>Empty<\/p>/);
  });

  it("says what is in hand to screen readers, which a sheet with memory does itself", () => {
    const game = crate();
    game.shopkeeper.hands = mushrooms(200, 0, { id: "lot-2" });
    expect(alone(game)).toMatch(/role="status">Carrying Mushrooms · 200 g · Fresh</);
    expect(list(game, "crate")).not.toContain('role="status"');
  });

  it("gives food and takes it back", () => {
    const game = crate();
    const move = (command: Parameters<typeof moveFood>[2]) =>
      moveFood(game.snapshot(), (asked) => game.dispatch(asked), command);
    expect(move({ type: "take", from: "crate", lotId: "lot-1", grams: 200 })?.focus).toBe("put crate");
    expect(move({ type: "put", to: "crate" })?.said).toBe("Put 200 g of Mushrooms in Delivery crate");
    expect(game.snapshot().crate.grams).toBe(500);
  });
});
