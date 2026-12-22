import { describe, expect, it } from "vitest";
import { TRANSITION_SECONDS, transitionShare } from "./transition";

describe("transitionShare", () => {
  it("starts at 0, is halfway at half time and ends at exactly 1", () => {
    expect(TRANSITION_SECONDS).toBe(0.25);
    expect(transitionShare(0)).toBe(0);
    expect(transitionShare(0.125)).toBeCloseTo(0.5, 12);
    expect(transitionShare(0.25)).toBe(1);
  });

  it("eases in and out without going back", () => {
    const shares = Array.from({ length: 26 }, (_, i) => transitionShare(i / 100));
    expect(shares).toEqual([...shares].sort((a, b) => a - b));
    expect(shares[1]).toBeLessThan(0.04);
    expect(shares[24]).toBeGreaterThan(0.96);
  });

  it.each([30, 60, 144])("arrives on time from summed frames at %i FPS", (fps) => {
    let elapsed = 0;
    const frames = Math.ceil(TRANSITION_SECONDS * fps);
    for (let i = 0; i < frames; i++) elapsed += 1 / fps;
    expect(transitionShare(elapsed)).toBe(1);
  });

  it.each([0.3, 100])("stays at 1 beyond the end, as at %s s", (elapsed) => {
    expect(transitionShare(elapsed)).toBe(1);
  });

  it.each([NaN, Infinity])("arrives rather than sticking on %s", (elapsed) => {
    expect(transitionShare(elapsed)).toBe(1);
  });

  it("stays at 0 for a time before the start", () => {
    expect(transitionShare(-1)).toBe(0);
  });
});
