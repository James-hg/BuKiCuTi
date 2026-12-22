import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { street } from "../game/content/scenes";
import { isActivation, Prompt } from "./Prompt";

const [entry] = street.sites;

describe("Prompt", () => {
  const html = renderToStaticMarkup(<Prompt site={entry} takeFocus={false} onActivate={() => {}} />);

  it("is a real button with the site's verb", () => {
    expect(html).toMatch(/^<button [^>]*type="button"/);
    expect(html).toContain(">Enter</span>");
  });

  it("shows the E key and names it for assistive technology", () => {
    expect(html).toMatch(/<kbd[^>]*aria-hidden="true"[^>]*>E<\/kbd>/);
    expect(html).toContain('aria-keyshortcuts="E"');
  });

  it("never takes focus by markup", () => {
    expect(html).not.toMatch(/autofocus/i);
  });
});

describe("isActivation", () => {
  const key = (fields: Partial<KeyboardEvent> = {}) =>
    ({
      key: "e",
      repeat: false,
      ctrlKey: false,
      metaKey: false,
      altKey: false,
      target: null,
      ...fields,
    }) as KeyboardEvent;

  it.each(["e", "E"])("takes a fresh press of %s", (pressed) => {
    expect(isActivation(key({ key: pressed }))).toBe(true);
  });

  it.each([
    ["a held key repeating", { repeat: true }],
    ["Ctrl+E", { ctrlKey: true }],
    ["Cmd+E", { metaKey: true }],
    ["Alt+E", { altKey: true }],
    ["another key", { key: "r" }],
    ["Enter, which the button handles", { key: "Enter" }],
  ])("ignores %s", (_, fields) => {
    expect(isActivation(key(fields))).toBe(false);
  });

  it("ignores typing in a text field", () => {
    const target = { closest: () => ({}) } as unknown as EventTarget;
    expect(isActivation(key({ target }))).toBe(false);
  });

  it("takes a press on an element outside any field", () => {
    const target = { closest: () => null } as unknown as EventTarget;
    expect(isActivation(key({ target }))).toBe(true);
  });
});
