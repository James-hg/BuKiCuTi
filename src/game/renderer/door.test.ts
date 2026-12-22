import { Container, type Graphics } from "pixi.js";
import { describe, expect, it } from "vitest";
import { street } from "../content/scenes";
import { loadFakeArt } from "./art.fake";
import { createDoorGlow, doorOutline, FLASH_SECONDS, isDoorHit } from "./door";
import { raised } from "./ink";
import { project } from "./projection";
import { addToStreet, drawStreet } from "./street";

loadFakeArt();

const door = street.sites[0].cell;
/** A point on the storefront wall, by distance along it and height in px. */
const onWall = (along: number, height: number) => raised(along, door.y + 1, height);

describe("the door's outline", () => {
  it("is the painted frame on the wall line", () => {
    const corners = [
      onWall(8.08, 0),
      onWall(8.92, 0),
      onWall(8.92, 84),
      onWall(8.08, 84),
    ];
    doorOutline(door).forEach((point, i) => {
      expect(point.x).toBeCloseTo(corners[i].x);
      expect(point.y).toBeCloseTo(corners[i].y);
    });
  });

  it.each([
    ["the middle", 8.5, 42],
    ["just inside the left edge", 8.09, 42],
    ["just inside the right edge", 8.91, 42],
    ["just under the top", 8.5, 83],
    ["just above the step", 8.5, 1],
  ])("takes a tap on %s", (_, along, height) => {
    expect(isDoorHit(door, onWall(along, height))).toBe(true);
  });

  it.each([
    ["left of it", 8.07, 42],
    ["right of it", 8.93, 42],
    ["above it", 8.5, 85],
    ["below it", 8.5, -1],
  ])("leaves a tap just %s as ground", (_, along, height) => {
    expect(isDoorHit(door, onWall(along, height))).toBe(false);
  });
});

describe("createDoorGlow", () => {
  function glow() {
    const made = createDoorGlow(door);
    const part = (label: string) => made.art.getChildByLabel(label) as Graphics;
    return { ...made, outline: part("outline"), fill: part("flash") };
  }

  const play = (made: { tick(seconds: number): void }, seconds: number) => {
    for (let i = 0; i < Math.round(seconds * 60); i++) made.tick(1 / 60);
  };

  it("starts dark", () => {
    const { outline, fill } = glow();
    expect([outline.visible, fill.visible]).toEqual([false, false]);
  });

  it("shows a steady outline only while ready", () => {
    const made = glow();
    made.setReady(true);
    play(made, 2);
    expect([made.outline.visible, made.outline.alpha]).toEqual([true, 1]);
    expect(made.fill.visible).toBe(false);
    made.setReady(false);
    expect(made.outline.visible).toBe(false);
  });

  it("flashes once, fading steadily, then goes dark", () => {
    const made = glow();
    made.flash();
    const alphas = [made.fill.alpha];
    for (let i = 1; i < FLASH_SECONDS * 60; i++) {
      made.tick(1 / 60);
      expect(made.fill.visible).toBe(true);
      alphas.push(made.fill.alpha);
    }
    expect(alphas[0]).toBe(1);
    expect(alphas).toEqual([...alphas].sort((a, b) => b - a));
    play(made, 0.5);
    expect(made.fill.visible).toBe(false);
  });

  it("restarts a flash already running", () => {
    const made = glow();
    made.flash();
    play(made, FLASH_SECONDS * 0.8);
    made.flash();
    expect(made.fill.alpha).toBe(1);
    play(made, FLASH_SECONDS * 0.8);
    expect(made.fill.visible).toBe(true);
    play(made, FLASH_SECONDS * 0.4);
    expect(made.fill.visible).toBe(false);
  });

  it.each([0, -1, NaN, Infinity])("ignores a tick of %s seconds", (seconds) => {
    const made = glow();
    made.flash();
    made.tick(0.1);
    const alpha = made.fill.alpha;
    made.tick(seconds);
    expect([made.fill.visible, made.fill.alpha]).toEqual([true, alpha]);
  });

  it("sorts over the door's wall and behind someone on the mat", () => {
    const art = drawStreet(street);
    const figure = new Container({ label: "figure" });
    figure.zIndex = project({ x: 8.5, y: 7.5 }).y;
    const made = createDoorGlow(door);
    addToStreet(art, made.art);
    addToStreet(art, figure);
    const props = art.getChildByLabel("props")!;
    props.sortChildren();

    const order = props.children.map((child) => child.label);
    // The door is painted on the restaurant's strip from x 48 to 96.
    const wall = order.indexOf("building-1");
    expect(order.indexOf(made.art.label)).toBeGreaterThan(wall);
    expect(order.indexOf(made.art.label)).toBeLessThan(order.indexOf("figure"));
    // The see-through effect fades every "building-" prop.
    expect(made.art.label.startsWith("building-")).toBe(false);
  });
});
