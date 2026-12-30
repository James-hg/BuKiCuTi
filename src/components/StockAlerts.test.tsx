import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Command } from "../game/core/commands";
import type { GameSnapshot } from "../game/core/snapshot";
import { Game } from "../game/core/game";
import { ignoreHeldEnter } from "./keys";
import { StockAlerts, stepped, suggested } from "./StockAlerts";
import { words } from "./StovePanel.fake";

const base = new Game().snapshot();

/** Mushrooms as given, the rest untouched. */
function snapshot(mushrooms: Partial<GameSnapshot["stock"]["foods"][number]> = {}, changed: Partial<GameSnapshot> = {}): GameSnapshot {
  const foods = base.stock.foods.map((food) => (food.foodId === "mushrooms" ? { ...food, ...mushrooms } : food));
  return { ...base, stock: { taughtBy: "book", mayStudy: false, foods }, ...changed };
}

type Element = ReactElement<Record<string, unknown>>;

/** Every element, going into the rows, which are components of their own. */
function elements(node: unknown): Element[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!isValidElement(node)) return [];
  const element = node as Element;
  if (typeof element.type === "function") {
    return elements((element.type as (props: object) => ReactNode)(element.props));
  }
  return [element, ...Object.values(element.props).flatMap(elements)];
}

function draw(game: GameSnapshot) {
  const sent: Command[] = [];
  const dispatch = (command: Command) => {
    sent.push(command);
    return { ok: true } as const;
  };
  const html = renderToStaticMarkup(<StockAlerts game={game} dispatch={dispatch} />);
  const tree = elements(<StockAlerts game={game} dispatch={dispatch} />);
  const button = (name: string) => tree.find(({ props }) => props["aria-label"] === name && !!props.onClick)!.props;
  return {
    html,
    sent,
    button,
    press: (name: string) => (button(name).onClick as () => void)(),
  };
}

describe("low stock alerts", () => {
  it("are not there before the lesson, or while it is being taken", () => {
    expect(draw(base).html).toBe("");
    expect(draw(snapshot({}, { work: { what: "studyStock", from: 0, until: 15 } })).html).toBe("");
  });

  it("show for each food what is here, coming, used and the level", () => {
    const { html } = draw(snapshot({ grams: 500, comingGrams: 2000, usedPerDay: 650, level: 700, low: false }));
    expect(words(html)).toContain("Mushrooms Here 500 g · Coming 2 kg · A day uses 650 g Warn at − 700 g + Suggest Off");
    expect(words(html)).toContain("A day uses nothing yet Warn at − Off + Suggest Off");
    expect(html.match(/<li/g)).toHaveLength(5);
    expect(words(html)).not.toContain("Running low");
  });

  it("mark a low food in words", () => {
    expect(words(draw(snapshot({ level: 100, low: true })).html)).toContain("Mushrooms Running low");
  });

  it("step by 100 g, suggest a day's use rounded up, and turn off", () => {
    const made = draw(snapshot({ level: 500, usedPerDay: 650 }));
    made.press("Warn at less: Mushrooms");
    made.press("Warn at more: Mushrooms");
    made.press("Suggest a level: Mushrooms");
    made.press("Turn the warning off: Mushrooms");
    expect(made.sent.map((command) => command.type === "setAlert" && command.grams)).toEqual([400, 600, 700, null]);
  });

  it("hold the buttons that can do nothing, without disabling them", () => {
    const made = draw(snapshot());
    for (const name of ["Warn at less", "Suggest a level", "Turn the warning off"]) {
      expect(made.button(`${name}: Mushrooms`)["aria-disabled"]).toBe(true);
      expect(made.button(`${name}: Mushrooms`).onKeyDown).toBe(ignoreHeldEnter);
      made.press(`${name}: Mushrooms`);
    }
    expect(made.sent).toEqual([]);
    expect(made.html).not.toMatch(/\sdisabled=/);
    made.press("Warn at more: Mushrooms");
    expect(made.sent).toEqual([{ type: "setAlert", foodId: "mushrooms", grams: 100 }]);
  });

  it("hold everything while the player is busy", () => {
    const made = draw(snapshot({ level: 700, usedPerDay: 650 }, { work: { what: "study", from: 0, until: 20 } }));
    made.press("Warn at more: Mushrooms");
    expect(made.sent).toEqual([]);
    expect(made.button("Warn at more: Mushrooms")["aria-disabled"]).toBe(true);
  });

  it.each([
    [0, null],
    [1, 100],
    [600, 600],
    [601, 700],
    [99_999, 20_000],
  ])("suggests for %i g a day: %s", (used, level) => {
    expect(suggested(used)).toBe(level);
  });

  it("stops at the ends", () => {
    expect(stepped(100, -1)).toBeNull();
    expect(stepped(null, 1)).toBe(100);
    expect(stepped(20_000, 1)).toBeNull();
    expect(stepped(19_900, 1)).toBe(20_000);
  });
});
