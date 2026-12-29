/**
 * For tests of the book, the cook call, the stove and its steps: a game to
 * stand in, and a component's own handlers without a page to draw it in.
 */
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { brothSteps } from "../game/content/menu";
import type { Game } from "../game/core/game";
import { gameInShop, openAt } from "../game/core/game.fake";
import type { FoodId } from "../game/content/foods";
import type { Portion } from "../game/kitchen/food";

type Element = ReactElement<Record<string, unknown>>;

/** Every element the component made, whichever prop holds it. */
function elements(node: unknown): Element[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!isValidElement(node)) return [];
  const element = node as Element;
  return [element, ...Object.values(element.props).flatMap(elements)];
}

/**
 * Draws `component`, which is called as a function so that its elements can be
 * looked through. What components inside it make is in the HTML only.
 */
export function draw(component: () => ReactNode) {
  let tree: ReactNode;
  const Probe = () => {
    tree = component();
    return tree;
  };
  const html = renderToStaticMarkup(<Probe />);
  const find = (test: (element: Element) => boolean) => elements(tree).find(test);
  const button = (name: string) =>
    find(
      ({ type, props }) =>
        type === "button" && (props["aria-label"] === name || props.children === name),
    )!;
  return {
    html,
    find,
    button,
    /** Clicks a button. `detail` counts clicks in a row. */
    press(name: string, detail = 1): void {
      (button(name).props.onClick as (event: { detail: number }) => void)({ detail });
    },
  };
}

/** The words of the HTML, without its tags. */
export const words = (html: string) =>
  html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

/** Whether the button with these words is held back. */
export const held = (html: string, name: string) =>
  new RegExp(`<button[^>]*aria-disabled="true"[^>]*>${name}<`).test(html);

/** Lets time run until the player is free. An open panel stays open. */
export function finishWork(game: Game): void {
  while (game.work) game.tick(0.5);
}

/** A game with the shopkeeper in the shop and this sheet open. */
export function gameAt(spot: "book" | "stove" | "orders"): Game {
  const game = gameInShop();
  openAt(game, spot);
  return game;
}

/** A game that has studied, made a good practice batch and is back at the stove. */
export function learnedGame(): Game {
  const game = gameAt("book");
  game.dispatch({ type: "study" });
  finishWork(game);
  openAt(game, "stove");
  game.dispatch({ type: "practise", steps: brothSteps });
  finishWork(game);
  return game;
}

/** Some food for a broth, fresh unless said otherwise. */
export function food(foodId: FoodId, grams: number, wear = 0): Portion {
  return {
    lot: {
      id: `${foodId}-1`,
      foodId,
      supplierId: "harbour",
      orderId: "order-1",
      grams,
      costCents: 100,
      arrivedAt: 540,
    },
    grams,
    wear,
  };
}
