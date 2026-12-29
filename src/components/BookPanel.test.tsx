import { describe, expect, it } from "vitest";
import { brothSteps } from "../game/content/menu";
import type { Game } from "../game/core/game";
import { openAt } from "../game/core/game.fake";
import { BookPanel, GRANDPA_SAYS } from "./BookPanel";
import { STEP_NAMES } from "./BrothSteps";
import { ignoreHeldEnter } from "./keys";
import { draw, finishWork, gameAt, held, words } from "./StovePanel.fake";

const STUDY = "Study the page, 20 min";

const book = (game: Game) =>
  draw(() => BookPanel({ game: game.snapshot(), dispatch: (command) => game.dispatch(command) }));

/** The four steps as listed, if they are. */
const listed = (html: string) =>
  [...html.matchAll(/<li>(.*?)<\/li>/g)].map(([, step]) => step);

describe("Grandpa's handbook", () => {
  it("has a stain over how the broth begins until somebody explains it", () => {
    const { html, button } = book(gameAt("book"));
    const text = words(html);
    expect(text).toContain("A brown stain covers how it begins.");
    expect(text).toContain("The cook at the market would know too.");
    expect(text.toLowerCase()).not.toContain("onions first");
    expect(listed(html)).toEqual([]);
    expect(button(STUDY).props.onKeyDown).toBe(ignoreHeldEnter);
  });

  it("is studied once, and read only when the studying is done", () => {
    const game = gameAt("book");
    book(game).press(STUDY, 2);
    expect(game.work).toBeNull();
    book(game).press(STUDY);
    expect(game.work).toMatchObject({ what: "study", until: game.clock.now + 20 });

    const busy = book(game);
    expect(held(busy.html, STUDY)).toBe(true);
    expect(words(busy.html)).toContain("Reading it until 7:2");
    expect(listed(busy.html)).toEqual([]);
    const { until } = game.work!;
    busy.press(STUDY);
    expect(game.work!.until).toBe(until);

    finishWork(game);
    const { html } = book(game);
    expect(words(html)).toContain("Brown the onions first");
    expect(listed(html)).toEqual(brothSteps.map((step) => STEP_NAMES[step]));
    expect(html).not.toContain(STUDY);
    expect(words(html)).not.toContain("stain");
  });

  it("can be read by one who was taught by the cook", () => {
    const game = gameAt("orders");
    game.dispatch({ type: "study" });
    finishWork(game);
    openAt(game, "book");
    const { html } = book(game);
    expect(words(html)).toContain("Brown the onions first");
    expect(listed(html)).toHaveLength(4);
  });

  it("says the clue in about 60 words", () => {
    expect(GRANDPA_SAYS).toContain("before any bone goes in");
    expect(GRANDPA_SAYS.split(" ").length).toBeLessThan(70);
  });
});
