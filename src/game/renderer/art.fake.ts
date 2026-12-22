import { Assets, Texture, TextureSource } from "pixi.js";
import table from "../../../public/art/sprites.json";
import { artUrl, type ArtName } from "./art";

/**
 * For tests: blank textures of the right size stand in for the art, which needs
 * a browser to load.
 */
export function loadFakeArt(): void {
  for (const name of Object.keys(table.sprites) as ArtName[]) {
    const { crop: [, , width, height], layers } = table.sprites[name];
    for (const layer of layers) {
      const url = artUrl(name, layer);
      if (Assets.cache.has(url)) continue;
      const source = new TextureSource({ width: width * table.scale, height: height * table.scale });
      Assets.cache.set(url, new Texture({ source }));
    }
  }
}
