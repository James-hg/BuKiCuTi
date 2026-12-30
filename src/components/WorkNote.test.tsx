import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { Game } from "../game/core/game";
import type { Work } from "../game/core/snapshot";
import { WorkNote } from "./WorkNote";

const base = new Game().snapshot();
const render = (work: Work | null, now: number) =>
  renderToStaticMarkup(<WorkNote game={{ ...base, now, work }} />);

it("is an empty live region while there is no work", () => {
  expect(render(null, 500)).toBe('<div role="status"></div>');
});

it.each([
  [500, "0.1 1"],
  [504, "0.5 1"],
  [509, "1 1"],
])("says what the work is, and at %i how far it is", (now, scale) => {
  const html = render({ what: "practise", from: 500, until: 510 }, now);
  expect(html).toContain("<p>Cooking a practice batch…</p>");
  expect(html).toContain(`scale:${scale}`);
});

it("says when tea is being made", () => {
  expect(render({ what: "makeTea", from: 500, until: 502 }, 500)).toContain("<p>Making tea…</p>");
});
