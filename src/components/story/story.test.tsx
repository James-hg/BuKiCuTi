import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { Game } from "../../game/core/game";
import { gameInShop, openAt } from "../../game/core/game.fake";
import { makePot, must, teaLunch, until } from "../ShopNews.fake";
import { SignPanel } from "../SignPanel";
import { draw, words } from "../StovePanel.fake";
import { Journal } from "./Journal";
import { NameShop, nameFits } from "./NameShop";
import { StoryPage } from "./StoryPage";
import { SignStory } from "./SignStory";
import { firstEvening, joined, judged, lineFormed, lunch, night } from "./story.fake";
import { beforeAndSince, foundingText, isUnnamed, luoSays } from "./words";

const nothing = () => {};
const snap = (game: Game) => game.snapshot();

function atSign(game: Game) {
  openAt(game, "sign");
  const spy = vi.fn(game.dispatch.bind(game));
  const read = vi.fn();
  return { ...draw(() => SignStory({ game: snap(game), dispatch: spy, onReadPage: read })), spy, read };
}
/** The whole sign, as words. */
const sign = (game: Game) =>
  words(
    renderToStaticMarkup(
      <SignPanel game={snap(game)} dispatch={game.dispatch.bind(game)} onSleep={nothing} onReadPage={nothing} />,
    ),
  );
const journal = (game: Game) =>
  words(renderToStaticMarkup(<Journal game={snap(game)} onOpen={nothing} onBegin={nothing} onClose={nothing} />));
const page = (game: Game, id: "founding" | "waiting") =>
  words(renderToStaticMarkup(<StoryPage page={id} game={snap(game)} onClose={nothing} />));
const naming = (game: Game, problem: "unreadable" | "unavailable" | null = null, onBack?: () => void) =>
  words(renderToStaticMarkup(<NameShop game={snap(game)} problem={problem} onName={nothing} onBack={onBack} />));

describe("the first page", () => {
  it("is for a new game that has not been asked, until it has", () => {
    const game = new Game();
    expect(isUnnamed(snap(game))).toBe(true);
    must(game, { type: "beginStory", shopName: "" });
    expect(isUnnamed(snap(game))).toBe(false);
  });

  it("is not for an older game, whose clock has moved", () => {
    const game = new Game();
    game.tick(60);
    expect(isUnnamed(snap(game))).toBe(false);
  });

  it("says where and with what, asks a name and offers the default", () => {
    const html = renderToStaticMarkup(<NameShop game={snap(new Game())} problem={null} onName={nothing} />);
    expect(words(html)).toContain(
      "Jianyang, Sichuan, 1994. You have rented a small room with one table, and ¥40.00 is left.",
    );
    expect(html).toContain('placeholder="Old Lane Hotpot"');
    expect(html).not.toContain("maxLength");
    expect(words(html)).toContain("Open the door");
    expect(words(html)).not.toContain("Back");
  });

  it.each([
    ["unreadable", "could not be read"],
    ["unavailable", "cannot be saved here"],
  ] as const)("still says that the save is %s", (problem, said) => {
    expect(naming(new Game(), problem)).toContain(said);
  });

  it("can be left by an older game", () => {
    expect(naming(new Game(), null, nothing)).toContain("Back");
  });

  it("counts a name as the game does, an emoji once", () => {
    expect(nameFits("a".repeat(24))).toBe(true);
    expect(nameFits("a".repeat(25))).toBe(false);
    expect(nameFits(`  ${"🍲".repeat(24)}  `)).toBe(true);
    const game = new Game();
    must(game, { type: "beginStory", shopName: "🍲".repeat(24) });
  });
});

describe("the sign", () => {
  it("has nothing of the story for a game without it", () => {
    const game = gameInShop();
    must(game, { type: "declineStory" });
    expect(atSign(game).html).toBe("");
  });

  it("offers the new page after a lunch, and keeps sleep", () => {
    const game = firstEvening();
    const { find, read, html } = atSign(game);
    expect(words(html)).toContain("A new page in your journal");
    const button = sign(game);
    expect(button.indexOf("Guests served")).toBeLessThan(button.indexOf("A new page"));
    expect(button.indexOf("A new page")).toBeLessThan(button.indexOf("Sleep &amp; continue"));
    const open = find(({ type }) => type === "button")!;
    (open.props.onClick as (event: { detail: number }) => void)({ detail: 1 });
    expect(read).toHaveBeenCalledWith("founding");
  });

  it("is still offered the next morning, and gone once read", () => {
    const game = firstEvening();
    night(game);
    expect(sign(game)).toContain("A new page in your journal");
    must(game, { type: "readPage", page: "founding" });
    expect(sign(game)).not.toContain("A new page");
  });

  it("says a page is in the journal only once one has been read with the sheet open", () => {
    const game = firstEvening();
    expect(atSign(game).html).not.toContain("The page is in your journal.");
    must(game, { type: "readPage", page: "founding" });
    expect(atSign(game).html).not.toContain("The page is in your journal.");
  });

  it("has Auntie Luo say how many left, with three answers and none marked", () => {
    const game = lineFormed();
    const lost = snap(game).story.shifts.at(-1)!;
    const { html } = atSign(game);
    expect(words(html)).toContain(`Auntie Luo: “${luoSays(snap(game)).replace("'", "&#x27;")}”`);
    expect(luoSays(snap(game))).toMatch(/^I saw \w+ (person|people) leave your door today\. My cousin said/);
    expect(lost.came - lost.paid).toBeGreaterThan(0);
    expect(words(html)).toContain("Tea for those who wait ¥1.00 for four cups, and your time to pour them. Each cup buys ten more minutes.");
    expect(words(html)).toContain("A smaller menu Only Garden and Mushroom pots. Quicker to prepare, and you lose the ¥16.00 pot.");
    expect(words(html)).toContain("Leave it as it is Nothing changes.");
    expect(html).not.toContain('aria-pressed="true"');
  });

  it("says the door was full when nobody left", () => {
    const game = lineFormed(Infinity);
    expect(luoSays(snap(game))).toBe("Your door was full today.");
  });

  it("says yesterday the next morning", () => {
    const game = lineFormed();
    night(game);
    expect(luoSays(snap(game))).toContain("leave your door yesterday.");
  });

  it.each([
    ["tea", "Tea for those who wait"],
    ["smallMenu", "A smaller menu"],
    ["asItIs", "Leave it as it is"],
  ] as const)("chooses %s at one press, not at the second of a double click", (welcome, name) => {
    const game = lineFormed();
    const { find, spy } = atSign(game);
    const button = find(({ type, props }) => type === "button" && JSON.stringify(props.children).includes(name))!;
    const click = button.props.onClick as (event: { detail: number }) => void;
    click({ detail: 2 });
    expect(spy).not.toHaveBeenCalled();
    click({ detail: 1 });
    expect(spy).toHaveBeenCalledWith({ type: "chooseWelcome", welcome });
    expect(game.story.welcome).toBe(welcome);
  });

  it("later offers the same for those who wait, with the present one marked", () => {
    const game = lineFormed();
    openAt(game, "sign");
    must(game, { type: "chooseWelcome", welcome: "tea" });
    must(game, { type: "closePanel" });
    night(game);
    lunch(game);
    const { html } = atSign(game);
    expect(words(html)).toContain("For those who wait");
    expect(words(html)).not.toContain("Auntie Luo");
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(words(html)).toContain("Tea for those who wait ✓");
  });

  it("has her words no more the morning after an answer, but before one it does", () => {
    const unanswered = lineFormed();
    night(unanswered);
    expect(words(atSign(unanswered).html)).toContain("Auntie Luo");

    const game = lineFormed();
    openAt(game, "sign");
    must(game, { type: "chooseWelcome", welcome: "smallMenu" });
    must(game, { type: "closePanel" });
    night(game);
    const { html } = atSign(game);
    expect(words(html)).not.toContain("Auntie Luo");
    expect(words(html)).toContain("For those who wait");
    expect(words(html)).toContain("A smaller menu ✓");
  });

  it("puts a new page before the line", () => {
    const game = lineFormed();
    // Unread on the evening the line formed.
    game.story.pages = ["founding"];
    game.story.read = [];
    const said = words(atSign(game).html);
    expect(said.indexOf("A new page")).toBeLessThan(said.indexOf("Auntie Luo"));
  });

  it("offers no answer while lunch is on", () => {
    const game = lineFormed();
    night(game);
    game.kitchen.stove.load({ ...game.kitchen.stove.save(), servings: 8 });
    game.clock.load({ now: game.clock.now + 4 * 60, spare: 0 });
    openAt(game, "sign");
    must(game, { type: "openShop", hours: 2 });
    openAt(game, "sign");
    expect(sign(game)).not.toContain("For those who wait");
    expect(sign(game)).not.toContain("Auntie Luo");
  });
});

describe("the journal", () => {
  it("offers to begin to a game that has not joined", () => {
    const game = gameInShop();
    expect(journal(game)).toContain("Begin the story");
    must(game, { type: "declineStory" });
    expect(journal(game)).toContain("Begin the story");
  });

  it("has the name, the pages and each lunch, newest first", () => {
    const game = judged();
    const said = journal(game);
    expect(said).toContain("Two Pots");
    expect(said).toContain("My first lunch");
    expect(said).toContain("The line at my door (new)");
    const days = [...said.matchAll(/Day (\d+) ·/g)].map(([, day]) => Number(day));
    expect(days).toEqual([...days].sort((a, b) => b - a));
    expect(days).toHaveLength(snap(game).story.shifts.length);
    expect(said).toMatch(/Day 1 · 2 h · 3 came, 3 paid, 0 left · sales ¥\d+\.00/);
  });

  it("shows a name with odd characters as text", () => {
    const html = renderToStaticMarkup(
      <Journal game={snap(joined('<b>"&'))} onOpen={nothing} onBegin={nothing} onClose={nothing} />,
    );
    expect(html).toContain("&lt;b&gt;&quot;&amp;");
  });
});

describe("the founding page", () => {
  it("tells the first lunch in which somebody paid, with its numbers", () => {
    const game = firstEvening();
    const [first] = snap(game).story.shifts;
    expect(page(game, "founding")).toContain(
      `Day 1. My first lunch. 3 people paid, and I took ¥${first.soldCents / 100}.00. It is a small room, but it is mine.`,
    );
  });

  it("says only that it is behind them for an older game with no record", () => {
    const game = gameInShop();
    lunch(game);
    night(game);
    must(game, { type: "beginStory", shopName: "" });
    const said = "The first lunch is behind me. It is a small room, but it is mine.";
    expect(foundingText(snap(game).story)).toBe(said);
    lunch(game);
    expect(snap(game).story.firstLunch).toBeNull();
    expect(foundingText(snap(game).story)).toBe(said);
  });
});

describe("the page on the line", () => {
  it("sets the lunches before beside those since, with the hours of each", () => {
    const game = judged();
    const { story } = snap(game);
    const { before, since } = beforeAndSince(story);
    expect(before.every((shift) => shift.day <= story.lineSince!)).toBe(true);
    expect(since).toHaveLength(2);
    expect(since[0].day).toBeGreaterThan(since[1].day);
    const said = page(game, "waiting");
    expect(said).toContain("Before");
    expect(said).toContain("Since");
    expect(said.match(/Open for/g)).toHaveLength(story.shifts.length);
    expect(said).toContain("Chosen A smaller menu");
    // Before the line there was nothing to choose.
    expect(said.match(/Chosen/g)).toHaveLength(since.length);
    expect(said).not.toMatch(/Nobody has paid|best|better|worse|score/i);
  });

  it("says what tea cost and did, for the lunches that had any", () => {
    expect(page(judged(), "waiting")).not.toMatch(/tea|cups/i);
    const game = teaLunch();
    makePot(game);
    until(game, () => game.guests.toAsk(game.clock.now) !== undefined);
    // With tea in hand, E at the door pours it.
    openAt(game, "guests");
    until(game, () => !game.day.inService);
    expect(snap(game).result.teaCents).toBe(100);
    expect(page(game, "waiting")).toContain("Spent on tea ¥1.00 Cups poured 1 Stayed for the tea 0");
  });

  it("says so plainly when nobody has paid since", () => {
    expect(page(judged(0), "waiting")).toContain("Nobody has paid since.");
  });

  it("still waits after a reload, until it is closed", () => {
    const game = judged();
    expect(snap(game).story.pages).toContain("waiting");
  });
});

it("names no company and tells no history", () => {
  const game = judged();
  const all = [sign(game), journal(game), page(game, "founding"), page(game, "waiting"), naming(game)].join(" ");
  expect(all).not.toMatch(/haidilao|history|real company/i);
});
