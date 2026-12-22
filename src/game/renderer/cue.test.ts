import { Container } from "pixi.js";
import { describe, expect, it } from "vitest";
import { createRejectCue, CUE_SECONDS, type RejectCue } from "./cue";

const AT = { x: 120, y: -40 };

/** Ticks whole frames at `fps` until `seconds` have passed. */
function play(cue: RejectCue, seconds: number, fps = 60): void {
  for (let i = 0; i < Math.round(seconds * fps); i++) cue.tick(1 / fps);
}

describe("createRejectCue", () => {
  it("starts hidden", () => {
    expect(createRejectCue().art.visible).toBe(false);
  });

  it("appears centered on the point it is shown at", () => {
    const cue = createRejectCue();
    cue.show(AT, 1);
    expect(cue.art.visible).toBe(true);
    expect(cue.art.alpha).toBe(1);
    expect([cue.art.x, cue.art.y]).toEqual([AT.x, AT.y]);

    const { minX, maxX, minY, maxY } = cue.art.getLocalBounds();
    expect((minX + maxX) / 2).toBeCloseTo(0);
    expect((minY + maxY) / 2).toBeCloseTo(0);
  });

  it.each([30, 60])("fades, then hides after CUE_SECONDS at %i FPS", (fps) => {
    const cue = createRejectCue();
    cue.show(AT, 1);
    const alphas = [cue.art.alpha];
    for (let i = 1; i < CUE_SECONDS * fps - 1; i++) {
      cue.tick(1 / fps);
      expect(cue.art.visible).toBe(true);
      alphas.push(cue.art.alpha);
    }
    expect(alphas).toEqual([...alphas].sort((a, b) => b - a));
    expect(alphas.at(-1)).toBeLessThan(0.2);

    play(cue, 2 / fps, fps);
    expect(cue.art.visible).toBe(false);
  });

  it("restarts a running cue without making more art", () => {
    const parent = new Container();
    const cue = createRejectCue();
    parent.addChild(cue.art);
    const pieces = cue.art.children.length;

    cue.show(AT, 1);
    play(cue, CUE_SECONDS * 0.8);
    cue.show({ x: 5, y: 6 }, 1);
    expect(cue.art.alpha).toBe(1);
    expect([cue.art.x, cue.art.y]).toEqual([5, 6]);
    expect(parent.children).toEqual([cue.art]);
    expect(cue.art.children).toHaveLength(pieces);

    // Past the first showing's end, still inside the second.
    play(cue, CUE_SECONDS * 0.5);
    expect(cue.art.visible).toBe(true);
    play(cue, CUE_SECONDS * 0.5);
    expect(cue.art.visible).toBe(false);
  });

  it("shows again after it has run out", () => {
    const cue = createRejectCue();
    cue.show(AT, 1);
    play(cue, 1);
    cue.show(AT, 1);
    expect([cue.art.visible, cue.art.alpha]).toEqual([true, 1]);
  });

  it.each([0, -1, NaN, Infinity, -Infinity])(
    "ignores a tick of %s seconds",
    (seconds) => {
      const cue = createRejectCue();
      cue.show(AT, 1);
      cue.tick(CUE_SECONDS / 2);
      const alpha = cue.art.alpha;
      cue.tick(seconds);
      expect([cue.art.visible, cue.art.alpha]).toEqual([true, alpha]);
    },
  );

  it.each([0.7, 2.7])("keeps its size on screen at zoom %s", (zoom) => {
    const world = new Container();
    world.scale.set(zoom);
    const cue = createRejectCue();
    world.addChild(cue.art);
    cue.show(AT, zoom);

    const { width, height } = cue.art.getBounds();
    // About 14 CSS px, whatever the camera does.
    for (const side of [width, height]) {
      expect(side).toBeGreaterThanOrEqual(13);
      expect(side).toBeLessThanOrEqual(15);
    }
  });
});
