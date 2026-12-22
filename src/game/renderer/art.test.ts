import { existsSync } from "node:fs";
import { Assets, type Sprite } from "pixi.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import table from "../../../public/art/sprites.json";
import { artUrl, GOLDEN, lit, loadArt, type ArtName } from "./art";
import { loadFakeArt } from "./art.fake";

const names = Object.keys(table.sprites) as ArtName[];
const urls = names.flatMap((name) =>
  table.sprites[name].layers.map((layer) => artUrl(name, layer)),
);
const sprites = (name: ArtName, cut?: { x: number; width: number }) =>
  lit(name, cut).children as Sprite[];

afterEach(() => vi.restoreAllMocks());

// First, while the cache is still empty.
describe("lit before the art is loaded", () => {
  it("throws rather than showing an empty street", () => {
    expect(() => lit("ferry")).toThrow("/art/ferry-base.webp is not loaded");
  });
});

describe("loadArt", () => {
  it("loads every layer of every sprite", async () => {
    const load = vi.spyOn(Assets, "load").mockResolvedValue({});
    await loadArt();
    expect(load).toHaveBeenCalledExactlyOnceWith(urls);
    expect(urls).toContain("/art/shadow.webp");
  });

  it("rejects when a sprite cannot be loaded", async () => {
    vi.spyOn(Assets, "load").mockRejectedValue(new Error("404"));
    await expect(loadArt()).rejects.toThrow("404");
  });

  it("has a committed file for every layer", () => {
    const missing = urls.filter((url) => !existsSync(`public${url}`));
    expect(missing).toEqual([]);
  });
});

describe("lit", () => {
  it("stacks the golden light: tinted base, then sun and glow added", () => {
    loadFakeArt();
    expect(sprites("restaurant").map(({ label, tint, alpha, blendMode }) => ({ label, tint, alpha, blendMode }))).toEqual([
      { label: "base", tint: 0x9ea8bd, alpha: 1, blendMode: "normal" },
      { label: "sun", tint: 0xffffff, alpha: 1, blendMode: "add" },
      { label: "glow", tint: 0xffffff, alpha: 0.3, blendMode: "add" },
    ]);
    expect(sprites("shadow").map(({ alpha }) => alpha)).toEqual([0.75]);
    expect(Object.isFrozen(GOLDEN)).toBe(true);
  });

  it.each(names)("places %s at its crop, at one image px per half projected px", (name) => {
    loadFakeArt();
    const [left, top, width, height] = table.sprites[name].crop;
    for (const sprite of sprites(name)) {
      expect([sprite.x, sprite.y, sprite.width, sprite.height]).toEqual([left, top, width, height]);
    }
  });

  it("takes a vertical strip of every layer", () => {
    loadFakeArt();
    const [left, top, , height] = table.sprites.restaurant.crop;
    for (const sprite of sprites("restaurant", { x: 96, width: 48 })) {
      expect([sprite.x, sprite.y, sprite.width, sprite.height]).toEqual([left + 96, top, 48, height]);
      expect([sprite.texture.frame.x, sprite.texture.frame.width]).toEqual([192, 96]);
    }
  });

  it("releases its strips with it and keeps the loaded picture", () => {
    loadFakeArt();
    const art = lit("restaurant", { x: 0, width: 48 });
    const strip = (art.children[0] as Sprite).texture;
    const { source } = strip;
    art.destroy({ children: true });
    expect(strip.destroyed).toBe(true);
    expect(source.destroyed).toBe(false);
    expect(() => lit("restaurant")).not.toThrow();
  });
});
