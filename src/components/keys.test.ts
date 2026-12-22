import { describe, expect, it, vi } from "vitest";
import { ignoreHeldEnter } from "./keys";

describe("ignoreHeldEnter", () => {
  it.each([
    ["a held Enter", "Enter", true, true],
    ["a fresh Enter", "Enter", false, false],
    ["a held Tab", "Tab", true, false],
  ])("with %s", (_, key, repeat, stopped) => {
    const preventDefault = vi.fn();
    ignoreHeldEnter({ key, repeat, preventDefault });
    expect(preventDefault).toHaveBeenCalledTimes(stopped ? 1 : 0);
  });
});
