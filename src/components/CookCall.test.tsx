import { describe, expect, it } from "vitest";
import type { Game } from "../game/core/game";
import { openAt } from "../game/core/game.fake";
import { COOK_SAYS, CookCall } from "./CookCall";
import { ignoreHeldEnter } from "./keys";
import { draw, finishWork, gameAt, held, words } from "./StovePanel.fake";

const CALL = "Call the market cook, 20 min";

const call = (game: Game) =>
  draw(() => CookCall({ game: game.snapshot(), dispatch: (command) => game.dispatch(command) }));

describe("calling the market cook", () => {
  it("teaches the broth over the telephone, once", () => {
    const game = gameAt("orders");
    expect(call(game).button(CALL).props.onKeyDown).toBe(ignoreHeldEnter);
    call(game).press(CALL, 2);
    expect(game.work).toBeNull();
    call(game).press(CALL);
    expect(game.work).toMatchObject({ what: "study", until: game.clock.now + 20 });
    expect(game.snapshot().recipe.taughtBy).toBe("cook");

    const busy = call(game);
    expect(held(busy.html, CALL)).toBe(true);
    expect(words(busy.html)).not.toContain("The market cook said");
    const { until } = game.work!;
    busy.press(CALL);
    expect(game.work!.until).toBe(until);

    finishWork(game);
    const { html } = call(game);
    expect(words(html)).toContain("The market cook said");
    expect(words(html)).toContain("No bone goes near that pot before they&#x27;re brown");
    expect(html).not.toContain("<button");
  });

  it("says nothing once the handbook has taught it", () => {
    const game = gameAt("book");
    game.dispatch({ type: "study" });
    finishWork(game);
    openAt(game, "orders");
    expect(words(call(game).html)).toBe("");
  });

  it("says it in about 60 words", () => {
    expect(COOK_SAYS.split(" ").length).toBeLessThan(70);
  });
});
