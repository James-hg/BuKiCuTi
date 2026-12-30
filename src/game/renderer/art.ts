/**
 * The game's painted sprites. tools/art renders them into public/art; the
 * table both sides read says where each sits and which light layers it has.
 */
import { Assets, Container, Rectangle, Sprite, Texture, type Application, type BLEND_MODES } from "pixi.js";
import table from "../../../public/art/sprites.json";
import { lightAt, type Light } from "./light";

export type ArtName = keyof typeof table.sprites;
type Layer = "base" | "sun" | "glow" | "shadow";

/** The light the layers were painted for, and what they have until `setLight`. */
export const GOLDEN: Light = Object.freeze(lightAt(17 * 60 + 30));

/** The sprites `lit` made, with the layer each shows. */
const LAYERS = new WeakMap<Container, Layer>();

const BLEND: Record<Layer, BLEND_MODES> = { base: "normal", sun: "add", glow: "add", shadow: "normal" };

/** How a layer is shown in a light. */
function look(layer: Layer, light: Light): { tint: number; alpha: number } {
  switch (layer) {
    case "base":
      return { tint: light.base, alpha: 1 };
    case "sun":
      return { tint: light.sun, alpha: light.sunAlpha };
    case "glow":
      return { tint: 0xffffff, alpha: light.glow };
    case "shadow":
      return { tint: 0xffffff, alpha: light.shadow };
  }
}

/** Shows everything under `root` that `lit` made in this light. */
export function setLight(root: Container, light: Light): void {
  const layer = LAYERS.get(root);
  if (layer) {
    const { tint, alpha } = look(layer, light);
    root.tint = tint;
    root.alpha = alpha;
  }
  for (const child of root.children) setLight(child, light);
}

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
    const sprite = new Sprite({ texture, label: layer, blendMode: BLEND[layer], ...look(layer, GOLDEN) });
    LAYERS.set(sprite, layer);
    sprite.scale.set(1 / table.scale);
    sprite.position.set(left + (cut?.x ?? 0), top);
    art.addChild(sprite);
  }
  return art;
}

/**
 * Sun and glow add alpha too, so they need an opaque layer behind the scene.
 * Returns what paints it in a sky's colours, golden hour's until then.
 */
export function addBackdrop(app: Application): (sky: Light["sky"]) => void {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const context = canvas.getContext("2d")!;
  const texture = Texture.from(canvas, true);
  let painted = "";
  const paint = (sky: Light["sky"]) => {
    const colours = sky.join();
    if (colours === painted) return;
    painted = colours;
    const gradient = context.createRadialGradient(128, 128, 0, 128, 128, 181);
    [0, 0.6, 1].forEach((at, i) => gradient.addColorStop(at, sky[i]));
    context.fillStyle = gradient;
    context.fillRect(0, 0, 256, 256);
    // The same texture, sent to the graphics card again.
    texture.source.update();
  };
  paint(GOLDEN.sky);

  const backdrop = new Sprite({ texture, label: "backdrop" });
  const resize = () => backdrop.setSize(app.screen.width, app.screen.height);
  resize();
  app.stage.addChildAt(backdrop, 0);
  app.renderer.on("resize", resize);
  backdrop.once("destroyed", () => {
    app.renderer.off("resize", resize);
    texture.destroy(true);
  });
  return paint;
}
