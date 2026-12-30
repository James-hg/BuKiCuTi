import { existsSync } from "node:fs";
import { Assets, Container, type Sprite } from "pixi.js";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import table from "../../../public/art/sprites.json";
import { artUrl, GOLDEN, lit, loadArt, setLight, type ArtName } from "./art";
import { loadFakeArt } from "./art.fake";
import { lightAt } from "./light";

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

describe("setLight", () => {
  const night = lightAt(22 * 60);
  const shown = (art: Container) =>
    (art.children as Sprite[]).map(({ label, tint, alpha }) => ({ label, tint, alpha }));

  beforeAll(loadFakeArt);

  it("shows every layer under the root in this light, however deep", () => {
    const root = new Container();
    const inner = new Container();
    const [house, strip, shadow] = [lit("restaurant"), lit("restaurant", { x: 48, width: 48 }), lit("shadow")];
    inner.addChild(strip, shadow);
    root.addChild(house, inner);
    setLight(root, night);
    for (const art of [house, strip]) {
      expect(shown(art)).toEqual([
        { label: "base", tint: night.base, alpha: 1 },
        { label: "sun", tint: night.sun, alpha: night.sunAlpha },
        { label: "glow", tint: 0xffffff, alpha: night.glow },
      ]);
    }
    expect(shown(shadow)).toEqual([{ label: "shadow", tint: 0xffffff, alpha: night.shadow }]);
  });

  it("leaves a piece's own fade and tint, and what `lit` did not make", () => {
    const piece = lit("ferry");
    piece.alpha = 0.4;
    const other = new Container({ label: "base", alpha: 0.5 });
    piece.addChild(other);
    setLight(piece, night);
    expect([piece.alpha, piece.tint, other.alpha, other.tint]).toEqual([0.4, 0xffffff, 0.5, 0xffffff]);
  });

  it("goes back to golden hour exactly", () => {
    const [fresh, changed] = [lit("pier"), lit("pier")];
    setLight(changed, night);
    setLight(changed, lightAt(17 * 60 + 30));
    expect(shown(changed)).toEqual(shown(fresh));
    expect(shown(fresh)[0].tint).toBe(GOLDEN.base);
  });
});
