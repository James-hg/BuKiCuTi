/**
 * The game's painted sprites. tools/art renders them into public/art; the
 * table both sides read says where each sits and which light layers it has.
 */
import { Assets, Container, Rectangle, Sprite, Texture, type Application, type BLEND_MODES } from "pixi.js";
import table from "../../../public/art/sprites.json";

export type ArtName = keyof typeof table.sprites;
type Layer = "base" | "sun" | "glow" | "shadow";

/** The one light the game ships with: golden hour, frozen. */
export const GOLDEN = Object.freeze({
  /** Tints the daylight base. The sun layers were rendered to sit on this. */
  base: Number.parseInt(table.baseTint.slice(1), 16),
  sun: 0xffffff,
  sunAlpha: 1,
  glow: 0.3,
  shadow: 0.75,
});

const LOOK: Record<Layer, { tint: number; alpha: number; blendMode: BLEND_MODES }> = {
  base: { tint: GOLDEN.base, alpha: 1, blendMode: "normal" },
  sun: { tint: GOLDEN.sun, alpha: GOLDEN.sunAlpha, blendMode: "add" },
  glow: { tint: 0xffffff, alpha: GOLDEN.glow, blendMode: "add" },
  shadow: { tint: 0xffffff, alpha: GOLDEN.shadow, blendMode: "normal" },
};

/** Where one layer of one sprite is served. */
export function artUrl(name: ArtName, layer: string): string {
  return `/art/${layer === name ? name : `${name}-${layer}`}.webp`;
}

/** Loads every sprite once. Rejects if one is missing. */
export async function loadArt(): Promise<void> {
  const names = Object.keys(table.sprites) as ArtName[];
  await Assets.load(
    names.flatMap((name) => table.sprites[name].layers.map((layer) => artUrl(name, layer))),
  );
}

/** One sprite's light layers, placed in projected px. `cut` takes a vertical strip. */
export function lit(name: ArtName, cut?: { x: number; width: number }): Container {
  const [left, top, , height] = table.sprites[name].crop;
  const art = new Container({ label: name });
  for (const layer of table.sprites[name].layers as Layer[]) {
    const url = artUrl(name, layer);
    if (!Assets.cache.has(url)) {
      throw new Error(`Art ${url} is not loaded. Await loadArt() first.`);
    }
    let texture = Assets.cache.get<Texture>(url);
    if (cut) {
      const { scale } = table;
      const frame = new Rectangle(cut.x * scale, 0, cut.width * scale, height * scale);
      const strip = new Texture({ source: texture.source, frame });
      // The source stays cached for the next mount. Only the strip goes.
      art.once("destroyed", () => strip.destroy());
      texture = strip;
    }
    const sprite = new Sprite({ texture, label: layer, ...LOOK[layer] });
    sprite.scale.set(1 / table.scale);
    sprite.position.set(left + (cut?.x ?? 0), top);
    art.addChild(sprite);
  }
  return art;
}

/** Sun and glow add alpha too, so they need an opaque layer behind the scene. */
export function addBackdrop(app: Application): void {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const context = canvas.getContext("2d")!;
  const sky = context.createRadialGradient(128, 128, 0, 128, 128, 181);
  sky.addColorStop(0, "#f2d4a6");
  sky.addColorStop(0.6, "#d8b88f");
  sky.addColorStop(1, "#a58b6e");
  context.fillStyle = sky;
  context.fillRect(0, 0, 256, 256);

  const texture = Texture.from(canvas, true);
  const backdrop = new Sprite({ texture, label: "backdrop" });
  const resize = () => backdrop.setSize(app.screen.width, app.screen.height);
  resize();
  app.stage.addChildAt(backdrop, 0);
  app.renderer.on("resize", resize);
  backdrop.once("destroyed", () => {
    app.renderer.off("resize", resize);
    texture.destroy(true);
  });
}
