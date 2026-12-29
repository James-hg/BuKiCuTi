import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { Game } from "../game/core/game";
import { gameInShop, openAt } from "../game/core/game.fake";
import { mushrooms } from "../game/kitchen/lot.fake";
import { tray } from "./TrayList.fake";
import { groupName, trayGroups } from "./TrayList.groups";
import { moveTray, TrayList } from "./TrayList";

// Focus, clicks and a condition changing under a focused button need a real
// page: those are checked in a browser.

/** A game with the fridge open and these trays on the top shelf. */
function open(...trays: ReturnType<typeof tray>[]): Game {
  const game = gameInShop();
  openAt(game, "fridge");
  for (const each of trays) game.kitchen.fridge.shelves[0].addTray(each);
  return game;
}

const memory = { picking: null, setPicking: () => {}, putAway: "", setPutAway: () => {} };

const props = (game: Game) => {
  const snapshot = game.snapshot();
  return {
    game: snapshot,
    dispatch: (command: Parameters<Game["dispatch"]>[0]) => game.dispatch(command),
    storage: snapshot.fridge.shelves[0],
    memory,
  };
};

const render = (game: Game) => renderToStaticMarkup(<TrayList {...props(game)} />);

/** The words of each row. */
const rows = (html: string) =>
  [...html.matchAll(/<li[^>]*>(.*?)<\/li>/g)].map(([, inner]) =>
    inner.replace(/<[^>]+>/g, "|").split("|").filter(Boolean),
  );

/** The name each button gives a screen reader. */
const labels = (html: string) =>
  [...html.matchAll(/<button[^>]*aria-label="([^"]*)"/g)].map(([, label]) => label);

type Element = ReactElement<Record<string, unknown>>;
const elements = (node: unknown): Element[] => {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!isValidElement(node)) return [];
  const element = node as Element;
  return [element, ...elements(element.props.children)];
};

/** The button with this name, as the list would draw it now. */
function button(game: Game, name: string): Element {
  let tree: ReactNode;
  const given = props(game);
  const Probe = () => {
    tree = TrayList(given);
    return tree;
  };
  renderToStaticMarkup(<Probe />);
  return elements(tree).find((each) => each.props["aria-label"] === name)!;
}

/** `detail` counts clicks in a row. */
const click = (game: Game, name: string, detail = 1) =>
  (button(game, name).props.onClick as (event: object) => void)({ detail, currentTarget: {} });

const TAKE_GARDEN = "Take a Garden pot tray from Top shelf";

describe("which trays share a row", () => {
  it("is one row for three of a pot in one condition, the oldest first", () => {
    const groups = trayGroups([tray("a", "garden"), tray("b", "garden", 100), tray("c", "garden", 50)]);
    expect(groups).toHaveLength(1);
    expect(groupName(groups[0])).toBe("Garden pot × 3");
    expect(groups[0].trays.map(({ id }) => id)).toEqual(["b", "c", "a"]);
  });

  it("is one row for each condition, the older one first", () => {
    const groups = trayGroups([tray("a", "garden"), tray("b", "garden", 4000), tray("c", "garden")]);
    expect(groups.map((group) => [groupName(group), group.condition])).toEqual([
      ["Garden pot", "Fair"],
      ["Garden pot × 2", "Fresh"],
    ]);
  });

  it("lists the pots in the menu's order", () => {
    const groups = trayGroups([tray("a", "house"), tray("b", "garden"), tray("c", "mushroom")]);
    expect(groups.map(({ potId }) => potId)).toEqual(["garden", "mushroom", "house"]);
  });
});

describe("the trays in a place", () => {
  it("shows each row with its condition, weight and a Take", () => {
    const game = open(tray("a", "garden"), tray("b", "garden"), tray("c", "house"));
    expect(rows(render(game))).toEqual([
      ["Garden pot × 2", "Fresh", "500 g", "Take"],
      ["House pot", "Fresh", "575 g", "Take"],
    ]);
  });

  it("is not there with no tray here or in hand", () => {
    expect(render(open())).toBe("");
  });

  it("takes the oldest of a row", () => {
    const game = open(tray("a", "garden"), tray("b", "garden", 100));
    click(game, TAKE_GARDEN);
    expect(game.snapshot().trays.map(({ id }) => id)).toEqual(["b"]);
  });

  it("takes one on a double click", () => {
    const game = open(tray("a", "garden"), tray("b", "garden"));
    click(game, TAKE_GARDEN);
    click(game, TAKE_GARDEN, 2);
    expect(game.snapshot().trays).toHaveLength(1);
  });

  it("does not act again while Enter is held", () => {
    const press = button(open(tray("a", "garden")), TAKE_GARDEN).props.onKeyDown as (e: object) => void;
    const repeat = vi.fn();
    press({ key: "Enter", repeat: true, preventDefault: repeat });
    expect(repeat).toHaveBeenCalled();
  });

  it("offers no fourth tray", () => {
    const game = open(tray("d", "garden"));
    game.shopkeeper.trays = [tray("a", "garden"), tray("b", "mushroom"), tray("c", "house")];
    expect(labels(render(game)).filter((label) => label.startsWith("Take"))).toEqual([]);
    expect(rows(render(game))).toEqual([["Garden pot", "Fresh", "250 g"]]);
  });

  it("offers no tray with loose food or a hot pot in hand", () => {
    const loose = open(tray("a", "garden"));
    loose.shopkeeper.hands = mushrooms(200);
    expect(labels(render(loose))).toEqual([]);
    const pot = open(tray("a", "garden"));
    pot.shopkeeper.dish = { tray: tray("b", "house"), overdone: false };
    expect(labels(render(pot))).toEqual([]);
  });

  it("has one Put button for each kind in hand", () => {
    const game = open();
    game.shopkeeper.trays = [tray("a", "garden"), tray("b", "garden"), tray("c", "house")];
    expect(labels(render(game))).toEqual([
      "Put Garden pot here, Top shelf",
      "Put House pot here, Top shelf",
    ]);
  });

  it("names the condition when one pot is carried in two", () => {
    const game = open();
    game.shopkeeper.trays = [tray("a", "garden"), tray("b", "garden", 4000)];
    expect(labels(render(game))).toEqual([
      "Put Fair Garden pot here, Top shelf",
      "Put Fresh Garden pot here, Top shelf",
    ]);
  });

  it("puts one tray down at a press, and one on a double click", () => {
    const game = open();
    game.shopkeeper.trays = [tray("a", "garden"), tray("b", "garden")];
    const name = "Put Garden pot here, Top shelf";
    click(game, name);
    click(game, name, 2);
    expect(game.snapshot().trays).toHaveLength(1);
    expect(game.snapshot().fridge.shelves[0].trays).toHaveLength(1);
  });

  it("says what is short on a full shelf, and does not ask", () => {
    const game = open();
    game.kitchen.fridge.shelves[0].add(mushrooms(2600));
    game.shopkeeper.trays = [tray("a", "house")];
    const html = render(game);
    expect(html).toContain("Needs 575 g, 400 g free.");
    expect(html).toContain('aria-disabled="true"');
    expect(html).not.toMatch(/\sdisabled/);
    const dispatch = vi.fn(() => ({ ok: true }) as const);
    expect(
      moveTray(game.snapshot(), dispatch, { type: "putTray", to: "top", trayId: "a" }),
    ).toBeNull();
    expect(dispatch).not.toHaveBeenCalled();
  });
});

describe("where focus goes after a tray moves", () => {
  const move = (game: Game, command: Parameters<typeof moveTray>[2]) =>
    moveTray(game.snapshot(), (asked) => game.dispatch(asked), command);

  it("after a take, stays on the row, then the next pot, then Put", () => {
    const game = open(tray("a", "garden"), tray("b", "garden"), tray("c", "house"));
    expect(move(game, { type: "takeTray", from: "top", trayId: "a" })).toEqual({
      focus: [
        "tray-take top garden/Fresh",
        "tray-take top house/Fresh",
        "tray-put top garden/Fresh",
      ],
      said: "",
    });
  });

  it("after a put, stays on the button, then the next kind, then Take", () => {
    const game = open();
    game.shopkeeper.trays = [tray("a", "garden"), tray("b", "house")];
    expect(move(game, { type: "putTray", to: "top", trayId: "a" })).toEqual({
      focus: [
        "tray-put top garden/Fresh",
        "tray-put top house/Fresh",
        "tray-take top garden/Fresh",
      ],
      said: "Put Garden pot on Top shelf",
    });
  });

  it("gives nothing when the game refuses", () => {
    const game = open();
    expect(move(game, { type: "takeTray", from: "top", trayId: "gone" })).toBeNull();
  });
});

describe("while the player is at work", () => {
  it("marks Take and Put as not for now, and keeps them in reach", () => {
    const game = open(tray("a", "garden"));
    game.shopkeeper.trays = [tray("b", "house")];
    game.work = { what: "makeTray", from: game.clock.now, until: game.clock.now + 3 };
    const html = render(game);
    expect(html.match(/aria-disabled="true"/g)).toHaveLength(2);
    expect(html).not.toMatch(/\sdisabled/);
    click(game, TAKE_GARDEN);
    expect(game.snapshot().trays).toHaveLength(1);
  });
});
