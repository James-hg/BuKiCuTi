import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { Game } from "../game/core/game";
import { gameInShop, openAt } from "../game/core/game.fake";
import type { Portion } from "../game/kitchen/food";
import { mushrooms } from "../game/kitchen/lot.fake";
import { IslandPanel } from "./IslandPanel";
import { tray } from "./TrayList.fake";
import { carrying } from "./CarriedItem";
import { makePot, teaLunch, until as passUntil } from "./ShopNews.fake";
import { draw, held, words as seen } from "./StovePanel.fake";
import { BinPanel } from "./BinPanel";
import { StorageList } from "./StorageList";
import { TrayList } from "./TrayList";

// That a press on the same spot makes the next tray needs a real page: that is
// checked in a browser.

const cabbage = (grams: number, wear = 0): Portion =>
  mushrooms(grams, wear, { id: "cabbage", foodId: "napaCabbage", grams });

/** A game with the island open and this food on it. */
function open(...food: Portion[]): Game {
  const game = gameInShop();
  openAt(game, "island");
  for (const portion of food) game.kitchen.island.add(portion);
  return game;
}

const render = (game: Game) =>
  renderToStaticMarkup(
    <IslandPanel game={game.snapshot()} dispatch={(command) => game.dispatch(command)} />,
  );

/** The words seen on the sheet, without the room held for the longest answer. */
const words = (html: string) =>
  html.replace(/<p[^>]*aria-hidden="true"[^>]*>[^<]*<\/p>/g, "").split(/<[^>]+>/).filter(Boolean);

type Element = ReactElement<Record<string, unknown>>;
const elements = (node: unknown): Element[] => {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!isValidElement(node)) return [];
  const element = node as Element;
  return [element, ...elements(element.props.children)];
};

/** The Portion button of a pot, as the sheet would draw it now. */
function button(game: Game, pot: string): Element {
  const snapshot = game.snapshot();
  let tree: ReactNode;
  const Probe = () => {
    tree = IslandPanel({ game: snapshot, dispatch: (command) => game.dispatch(command) });
    return tree;
  };
  renderToStaticMarkup(<Probe />);
  return elements(tree).find(({ props }) => props["aria-label"] === `Portion a ${pot} tray`)!;
}

/** `detail` counts clicks in a row. */
const click = (game: Game, pot: string, detail = 1) =>
  (button(game, pot).props.onClick as (event: { detail: number }) => void)({ detail });

/** Waits until the player is free again. */
const finish = (game: Game) => {
  while (game.snapshot().work) game.tick(0.5);
};

describe("the three pots", () => {
  it("shows each with its price and what goes on its tray", () => {
    const shown = words(render(open()));
    for (const line of [
      "Garden pot", "¥7.00", "250 g napa cabbage",
      "Mushroom pot", "¥10.00", "250 g napa cabbage, 125 g mushrooms",
      "House pot", "¥16.00", "250 g napa cabbage, 125 g mushrooms, 200 g sliced beef",
    ]) {
      expect(shown).toContain(line);
    }
  });

  it("says what each is short of, before it is pressed", () => {
    const shown = words(render(open(cabbage(250))));
    expect(shown).toContain("Needs 125 g more mushrooms");
    expect(shown).toContain("Needs 125 g more mushrooms, 200 g more sliced beef");
    expect(shown.filter((line) => line.startsWith("Needs"))).toHaveLength(2);
  });

  it("does not count spoiled food", () => {
    const shown = words(render(open(cabbage(250), mushrooms(125, 4000))));
    expect(shown).toContain("Needs 125 g more mushrooms");
  });

  it("keeps a button in reach that cannot be used, and says why", () => {
    const html = render(open());
    const tags = html.match(/<button[^>]*aria-label="Portion[^>]*>/g)!;
    expect(tags).toHaveLength(3);
    for (const tag of tags) {
      expect(tag).toContain('aria-disabled="true"');
      expect(tag).not.toMatch(/\sdisabled/);
      const id = tag.match(/aria-describedby="([^"]+)"/)![1];
      expect(html).toContain(`id="${id}"`);
    }
  });
});

describe("portioning a tray", () => {
  it("takes three minutes, then the tray is listed on the island", () => {
    const game = open(cabbage(1000), mushrooms(500));
    const from = game.clock.now;
    click(game, "Mushroom pot");
    expect(game.snapshot().work).toEqual({ what: "makeTray", from, until: from + 3 });
    finish(game);
    expect(game.clock.now).toBe(from + 3);
    const shown = words(render(game));
    expect(shown.slice(shown.indexOf("Prep island", shown.indexOf("Portion")))).toContain("Mushroom pot");
    expect(game.snapshot().island.trays.map(({ potId }) => potId)).toEqual(["mushroom"]);
  });

  it("uses the oldest food first", () => {
    const game = open(cabbage(250), mushrooms(125, 0, { id: "new" }), mushrooms(125, 900, { id: "old" }));
    click(game, "Mushroom pot");
    expect(game.snapshot().island.contents.map(({ lot }) => lot.id)).toEqual(["new"]);
  });

  it("makes one tray on a double click", () => {
    const game = open(cabbage(1000));
    click(game, "Garden pot");
    finish(game);
    click(game, "Garden pot", 2);
    expect(game.snapshot().island.trays).toHaveLength(1);
  });

  it("makes three at three presses, each once the last is done", () => {
    const game = open(cabbage(1000));
    for (let i = 0; i < 3; i++) {
      click(game, "Garden pot");
      finish(game);
    }
    expect(words(render(game))).toContain("Garden pot × 3");
  });

  it("marks every button as not for now while at work", () => {
    const game = open(cabbage(1000));
    click(game, "Garden pot");
    const html = render(game);
    const tags = html.match(/<button[^>]*aria-label="Portion[^>]*>/g)!;
    for (const tag of tags) expect(tag).toContain('aria-disabled="true"');
    click(game, "Garden pot");
    expect(game.snapshot().island.trays).toHaveLength(1);
  });

  it("does not act again while Enter is held", () => {
    const press = button(open(), "Garden pot").props.onKeyDown as (event: object) => void;
    const repeat = vi.fn();
    press({ key: "Enter", repeat: true, preventDefault: repeat });
    expect(repeat).toHaveBeenCalled();
  });
});

describe("what lies on the island", () => {
  it("has trays before loose food, and weighs both", () => {
    const game = open(cabbage(1000));
    game.kitchen.island.addTray(tray("a", "house"));
    const shown = words(render(game));
    expect(shown).toContain("1.575 kg");
    expect(shown.lastIndexOf("House pot")).toBeLessThan(shown.indexOf("Napa cabbage"));
  });

  it("can be loose food brought from elsewhere", () => {
    const game = open();
    game.shopkeeper.hands = cabbage(500);
    expect(render(game)).toContain('aria-label="Put back here, Prep island"');
  });

  it("says once what must be put down to take a tray", () => {
    const game = open(cabbage(250));
    game.kitchen.island.addTray(tray("a", "garden"));
    game.shopkeeper.hands = mushrooms(200);
    const why = words(render(game)).filter((line) => line === "Put the Mushrooms down before taking a tray.");
    expect(why).toHaveLength(1);
  });

  it("says once what must be put down to take loose food", () => {
    const game = open(cabbage(250));
    game.shopkeeper.trays = [tray("a", "garden")];
    const html = render(game);
    expect(words(html).filter((line) => line === "Put your trays down before taking loose food.")).toHaveLength(1);
    expect(html).not.toContain("Take all");
  });

  it("says once that three trays is all", () => {
    const game = open();
    game.kitchen.island.addTray(tray("d", "garden"));
    game.shopkeeper.trays = [tray("a", "garden"), tray("b", "mushroom"), tray("c", "house")];
    const html = render(game);
    expect(words(html).filter((line) => line === "Three trays is all you can carry.")).toHaveLength(1);
    expect(html).not.toContain('aria-label="Take a');
  });
});

describe("tea at the island", () => {
  const sheetOf = (game: Game) =>
    draw(() => IslandPanel({ game: game.snapshot(), dispatch: game.dispatch.bind(game) }));
  /** The tea card's own parts, which `draw` cannot reach inside it. */
  const card = (game: Game) => {
    const html = renderToStaticMarkup(
      <IslandPanel game={game.snapshot()} dispatch={game.dispatch.bind(game)} />,
    );
    return { html, words: seen(html) };
  };
  const press = (game: Game, detail = 1) => {
    const teaPot = sheetOf(game).find(({ props }) => "game" in props && !("storage" in props))!;
    const Card = teaPot.type as (props: object) => React.ReactNode;
    const drawn = draw(() => Card(teaPot.props));
    const name = game.snapshot().tea.cups ? "Put the tea away" : "Make a pot of tea";
    drawn.press(name, detail);
  };
  function atIsland(): Game {
    const game = teaLunch();
    openAt(game, "island");
    return game;
  }

  it("is offered only in a lunch with tea chosen", () => {
    expect(card(atIsland()).words).toContain("Tea for the line ¥1.00 4 cups. Each buys a guest 10 more min. Make tea");
    expect(card(open()).html).not.toContain("tea");
    const other = atIsland();
    other.story.choose("asItIs");
    expect(card(other).html).not.toContain("tea");
  });

  it("makes a pot, and then puts it away, but not on a double click", () => {
    const game = atIsland();
    press(game);
    expect(game.snapshot().tea.cups).toBe(4);
    expect(card(game).html).toContain('aria-label="Put the tea away" aria-disabled="true"');
    finish(game);
    expect(card(game).words).toContain("Put away No money back for what is left.");
    expect(card(game).words).toContain("Carrying tea · 4 cups");
    press(game, 2);
    expect(game.snapshot().tea.cups).toBe(4);
    press(game);
    expect(game.snapshot().tea.cups).toBe(0);
  });

  it("says why no pot can be made", () => {
    const full = atIsland();
    full.shopkeeper.trays = [tray("t-1", "garden")];
    expect(card(full).words).toContain("Make tea Put down what you carry.");
    expect(held(card(full).html, "Make tea")).toBe(true);
    const poor = atIsland();
    poor.cashbook.record({ id: "spent", at: poor.clock.now, reason: "order", cents: -3950 });
    expect(card(poor).words).toContain("Make tea You need ¥1.00.");
  });

  it("takes the Take buttons away from every list while it is in hand", () => {
    const game = teaLunch();
    game.kitchen.island.add(mushrooms(500));
    game.kitchen.island.addTray(tray("t-2", "garden"));
    makePot(game);
    openAt(game, "island");
    const snapshot = game.snapshot();
    const lists = renderToStaticMarkup(
      <StorageList game={snapshot} dispatch={game.dispatch.bind(game)} storage={snapshot.island}>
        <TrayList
          game={snapshot}
          dispatch={game.dispatch.bind(game)}
          storage={snapshot.island}
          memory={{ picking: null, setPicking() {}, putAway: "", setPutAway() {} }}
        />
      </StorageList>,
    );
    expect(lists).not.toContain(">Take");
    expect(card(game).words).toContain("Pour the tea, or put it away at the island, before taking anything.");
  });

  it("is not thrown in the bin, which says where it goes", () => {
    const game = teaLunch();
    makePot(game);
    openAt(game, "bin");
    const html = renderToStaticMarkup(<BinPanel game={game.snapshot()} dispatch={game.dispatch.bind(game)} />);
    expect(seen(html)).toContain("Tea is put away at the island.");
    expect(html).not.toContain("Your hands are empty");
  });

  it("is named in the hand, one cup or more", () => {
    const game = teaLunch();
    passUntil(game, () => true);
    game.shopkeeper.tea = 1;
    expect(carrying(game.snapshot())).toBe("Carrying tea · 1 cup");
  });
});
