import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Game } from "../game/core/game";
import { openAt } from "../game/core/game.fake";
import { minutes, must, opened, takeOrder, tray, untilGuest, walk, withBroth } from "./ShopNews.fake";
import { words } from "./StovePanel.fake";
import { Tickets } from "./Tickets";

const render = (game: Game) => renderToStaticMarkup(<Tickets game={game.snapshot()} />);

/** The words of each line in the list of this name. */
const lines = (html: string, name: string) =>
  [...(html.match(new RegExp(`<ul[^>]*aria-label="${name}">(.*?)</ul>`))?.[1] ?? "").matchAll(/<li[^>]*>(.*?)<\/li>/g)]
    .map(([, text]) => words(text));

describe("Tickets", () => {
  it("is not there while the shop is shut", () => {
    expect(render(withBroth())).toBe("");
  });

  it("says until when the shop is open, then that the door is closed", () => {
    const game = opened();
    expect(render(game)).toContain("Open until 9:00 AM");
    untilGuest(game, 0, "atDoor");
    takeOrder(game, "garden");
    openAt(game, "sign");
    must(game, { type: "closeShop" });
    expect(render(game)).toContain("The door is closed");
  });

  it("lists the pot written down, the guest's place and how long they will wait", () => {
    const game = opened();
    untilGuest(game, 0, "atDoor");
    expect(lines(render(game), "Guests")).toEqual(["Not asked yet · First in line · 30 min left"]);
    takeOrder(game, "garden");
    untilGuest(game, 1, "atDoor");
    takeOrder(game, "mushroom");
    expect(lines(render(game), "Guests")).toEqual([
      "Garden pot · At the table · 13 min left",
      "Mushroom pot · First in line · 45 min left",
    ]);
  });

  it("says who has a cup of tea", () => {
    const game = opened();
    untilGuest(game, 0, "atDoor");
    game.guests.pourTea(4, game.clock.now);
    expect(lines(render(game), "Guests")).toEqual(["Not asked yet · First in line · has tea · 40 min left"]);
  });

  it("makes under ten minutes stand out by a mark, words and a frame", () => {
    const game = opened();
    untilGuest(game, 0, "atDoor");
    takeOrder(game, "garden");
    minutes(game, 35);
    expect(render(game)).not.toContain('class="urgent');
    expect(lines(render(game), "Guests")[0]).toBe("Garden pot · At the table · 10 min left");
    minutes(game, 1);
    const html = render(game);
    expect(lines(html, "Guests")[0]).toBe("! Garden pot · At the table · only 9 min left");
    expect(html).toMatch(/<li class="[^"]*urgent[^"]*"><strong aria-hidden="true">! <\/strong>/);
  });

  it("follows the pot on the stove and the meal at the table", () => {
    const game = opened();
    untilGuest(game, 0, "atDoor");
    takeOrder(game, "garden");
    game.shopkeeper.trays = [tray("garden")];
    walk(game, "stove");
    must(game, { type: "interact" });
    const pot = () => lines(render(game), "On the stove")[0];
    expect(pot()).toBe("Garden pot: heating, ready in 10 min");
    minutes(game, 10);
    expect(pot()).toBe("Garden pot: ready to lift");
    minutes(game, 10);
    expect(pot()).toBe("! Garden pot: ready, spoils in 10 min");
    minutes(game, 10);
    expect(pot()).toBe("! Garden pot: spoiled, for the bin");

    must(game, { type: "interact" });
    game.shopkeeper.dish = { tray: tray("garden"), overdone: false };
    walk(game, "table");
    must(game, { type: "interact" });
    expect(lines(render(game), "Guests")[0]).toBe("Garden pot · At the table · eating");
    minutes(game, 15);
    expect(lines(render(game), "Guests")[0]).toBe("Garden pot · At the table · wants to pay");
  });

  it("says while the table needs clearing", () => {
    const game = opened();
    expect(render(game)).not.toContain("needs clearing");
    game.guests.tableDirty = true;
    expect(render(game)).toContain("The table needs clearing.");
  });

  it("says when no bowl is clean", () => {
    const game = opened();
    game.kitchen.dishes.clean = 0;
    expect(render(game)).toContain("No clean bowls. Wash up.");
  });
});
