import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Command } from "../game/core/commands";
import type { Game } from "../game/core/game";
import { gameInShop, openAt } from "../game/core/game.fake";
import { mushrooms, stockFridge } from "../game/kitchen/lot.fake";
import { FridgePanel, turnDial } from "./FridgePanel";
import { tray } from "./TrayList.fake";

// Opening, closing, focus and the amount row need a real dialog: those are
// checked in a browser.

/** A game with the fridge open on the starter stock, or with bare shelves. */
function open({ stocked = true } = {}): Game {
  const game = gameInShop();
  if (stocked) stockFridge(game.kitchen);
  openAt(game, "fridge");
  return game;
}

const render = (game: Game) =>
  renderToStaticMarkup(
    <FridgePanel game={game.snapshot()} dispatch={(command) => game.dispatch(command)} />,
  );

/** The text of each element of one tag, in order. */
const texts = (html: string, tag: string) =>
  [...html.matchAll(new RegExp(`<${tag}[^>]*>(.*?)</${tag}>`, "g"))].map(
    ([, inner]) => inner.replace(/<[^>]+>/g, "|").split("|").filter(Boolean),
  );

const takeTop = (grams: number): Extract<Command, { type: "take" }> => ({
  type: "take",
  from: "top",
  lotId: "mushroom-01",
  grams,
});

/** What the starter stock's lots say they are. */
const origin = (bought: string) => `Riverside Produce, 7:00 AM · ${bought} for ¥0.00`;

/** A lot of mushrooms that can be taken, as the sheet lists it. */
const row = (left: string, about: string) => [
  "Mushrooms",
  "Fresh",
  left,
  about,
  "Take",
  "Take all",
];

/** The attributes of the dial's button with this name. */
const dial = (html: string, way: "colder" | "warmer") =>
  html.match(new RegExp(`<button[^>]*aria-label="Set the fridge 1°C ${way}"[^>]*>`))![0];

describe("FridgePanel", () => {
  const html = render(open());

  it("is a sheet named for the fridge", () => {
    const labelledBy = html.match(/<dialog[^>]*aria-labelledby="([^"]+)"/)![1];
    expect(html).toMatch(new RegExp(`<h2 id="${labelledBy}"[^>]*>Fridge 01</h2>`));
  });

  it("shows both temperatures and why the open door matters", () => {
    expect(texts(html, "p")[0]).toEqual(["Actual 3°C", "Warming: door open"]);
    expect(texts(html, "output")).toEqual([["Target 3°C"]]);
    expect(texts(html, "p")[1]).toEqual(["Food keeps best at 5°C or colder."]);
  });

  it("follows the temperature as it rises", () => {
    const game = open();
    for (let i = 0; i < 5; i++) game.tick(0.5);
    expect(texts(render(game), "p")[0][0]).toBe("Actual 3.5°C");
  });

  it("lists each shelf's lots with their weight, condition and origin", () => {
    expect(texts(html, "h3").flat()).toEqual(["Top shelf", "Lower shelf"]);
    expect(texts(html, "li")).toEqual([
      row("500 g", origin("500 g")),
      row("300 g", origin("300 g")),
    ]);
  });

  it("says how full each shelf is", () => {
    expect(html).toContain(">500 g of 3 kg<");
    expect(html).toContain(">300 g of 3 kg<");
  });

  it("keeps two lots of the same food as two rows", () => {
    const game = open();
    game.kitchen.fridge.shelves[0].add(mushrooms(1250, 0, { id: "lot-2" }));
    expect(texts(render(game), "li").map((lot) => lot[2])).toEqual([
      "500 g",
      "1.25 kg",
      "300 g",
    ]);
  });

  it("says Empty for a shelf with nothing on it, with no list", () => {
    const bare = render(open({ stocked: false }));
    expect(bare.match(/>Empty</g)).toHaveLength(2);
    expect(bare.match(/>0 g of 3 kg</g)).toHaveLength(2);
    expect(bare).not.toContain("<ul");
    expect(html).not.toContain("Empty");
  });

  it("offers to take each lot or all of it, naming it, and to close the door", () => {
    expect(texts(html, "button")).toEqual([
      ["−"],
      ["+"],
      ["Take"],
      ["Take all"],
      ["Take"],
      ["Take all"],
      ["Close door"],
    ]);
    expect(html).toContain('aria-label="Take Mushrooms, 500 g, from Top shelf"');
    expect(html).toContain('aria-label="Take all of Mushrooms, 300 g, from Lower shelf"');
    expect(html.match(/<button type="button"/g)).toHaveLength(7);
    expect(html).not.toContain("disabled=\"true");
  });

  it("says nothing of the hand, and has no Put back, with empty hands", () => {
    expect(html).toMatch(/<p[^>]*role="status"><\/p>/);
    expect(html).not.toContain("Put back");
    expect(html).not.toContain("Carrying");
  });

  describe("while carrying", () => {
    const game = open();
    game.dispatch(takeTop(200));
    const carrying = render(game);

    it("says what is in hand, to screen readers too", () => {
      expect(carrying).toMatch(
        /<p[^>]*role="status">Carrying Mushrooms · 200 g · Fresh<\/p>/,
      );
    });

    it("offers to put it back on each shelf", () => {
      expect(texts(carrying, "button")).toEqual([
        ["−"],
        ["+"],
        ["Take"],
        ["Take all"],
        ["Put back here"],
        ["Put back here"],
        ["Close door"],
      ]);
      expect(carrying).toContain('aria-label="Put back here, Lower shelf"');
    });

    it("says why another lot cannot be taken, with no button for it", () => {
      expect(texts(carrying, "li")).toEqual([
        row("300 g", origin("500 g")),
        [
          "Mushrooms",
          "Fresh",
          "300 g",
          origin("300 g"),
          "You are holding another lot. Put it back first.",
        ],
      ]);
    });

    it("offers to put it back on a bare shelf", () => {
      const bare = open({ stocked: false });
      bare.shopkeeper.hands = mushrooms(200);
      const html = render(bare);
      expect(html.match(/>Empty</g)).toHaveLength(2);
      expect(texts(html, "button")).toEqual([
        ["−"],
        ["+"],
        ["Put back here"],
        ["Put back here"],
        ["Close door"],
      ]);
    });
  });
});

describe("the dial", () => {
  const press = (game: Game, by: -1 | 1) =>
    turnDial(game.snapshot(), (command) => game.dispatch(command), by);

  /** An open fridge with its target at `targetC`. */
  function setTo(targetC: number): Game {
    const game = open();
    game.dispatch({ type: "setFridge", targetC });
    return game;
  }

  it("is one group with a name", () => {
    expect(render(open())).toMatch(/<div[^>]*role="group" aria-label="Fridge temperature">/);
  });

  it("turns a degree for each of three quick presses", () => {
    const game = open();
    press(game, 1);
    press(game, 1);
    press(game, 1);
    expect(game.snapshot().fridge.targetC).toBe(6);
    press(game, -1);
    expect(game.snapshot().fridge.targetC).toBe(5);
  });

  it.each([
    [1, "colder", "warmer", "Coldest"],
    [10, "warmer", "colder", "Warmest"],
  ] as const)("is spent but in reach at %i°C, and says so", (targetC, spent, other, word) => {
    const game = setTo(targetC);
    const html = render(game);
    expect(dial(html, spent)).toContain('aria-disabled="true"');
    expect(dial(html, spent)).not.toMatch(/\sdisabled/);
    expect(dial(html, other)).toContain('aria-disabled="false"');
    const id = dial(html, spent).match(/aria-describedby="([^"]+)"/)![1];
    expect(html).toContain(`id="${id}" class="`);
    expect(html).toMatch(new RegExp(`id="${id}"[^>]*>${word}<`));
    press(game, targetC === 1 ? -1 : 1);
    expect(game.snapshot().fridge.targetC).toBe(targetC);
  });

  it("names no limit in between", () => {
    const html = render(open());
    expect(html).not.toContain("Coldest");
    expect(html).not.toContain("Warmest");
  });

  it("changes the target at once while the open door still warms the fridge", () => {
    const game = open();
    press(game, -1);
    expect(game.snapshot().fridge).toMatchObject({ targetC: 2, actualC: 3 });
    for (let i = 0; i < 5; i++) game.tick(0.5);
    const html = render(game);
    expect(texts(html, "p")[0]).toEqual(["Actual 3.5°C", "Warming: door open"]);
    expect(texts(html, "output")).toEqual([["Target 2°C"]]);
  });

  it("stops saying it warms once the fridge is as warm as the room", () => {
    const game = open();
    game.kitchen.fridge.actualC = 20;
    expect(texts(render(game), "p")[0]).toEqual(["Actual 20°C", "Door open"]);
  });
});

describe("trays in the fridge", () => {
  const shelved = () => {
    const game = open();
    game.kitchen.fridge.shelves[0].addTray(tray("a", "house"));
    return game;
  };

  it("come before the loose food, and weigh and take room with it", () => {
    const html = render(shelved());
    expect(html).toContain(">1.075 kg of 3 kg<");
    expect(texts(html, "li").map((row) => row[0])).toEqual(["House pot", "Mushrooms", "Mushrooms"]);
  });

  it("do not leave a shelf of trays alone called Empty", () => {
    const game = open({ stocked: false });
    game.kitchen.fridge.shelves[0].addTray(tray("a", "house"));
    expect(render(game).match(/>Empty</g)).toHaveLength(1);
  });

  it("say why no loose food can be taken while trays are carried", () => {
    const game = shelved();
    game.shopkeeper.trays = [tray("b", "garden")];
    const html = render(game);
    expect(html).toContain(">Put your trays down before taking loose food.<");
    expect(html).not.toContain("Take all");
    expect(html).toMatch(/role="status">Carrying 1 tray · Garden pot, Fresh</);
  });
});
