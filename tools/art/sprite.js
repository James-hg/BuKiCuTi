/**
 * Turns traced light into a sprite's layers:
 *   base    soft neutral daylight without sun
 *   sun     what the golden sun adds over the base under the game's base tint
 *   glow    what windows and lamps add
 *   shadow  the shopkeeper's shadow as dark ink with alpha
 * Traced at 4 px per projected px and averaged down to 2, for smooth edges.
 */
import { guestModel } from "./guests.js";
import { actorModel, streetModel } from "./models.js";
import { AT, TYPE, UNSEEN } from "./scene.js";
import { shopModel } from "./shop.js";
import { trace } from "./trace.js";

const SAMPLES = 64;
const QUALITY = 0.9;
/** A sprite too large to trace at once, cut into this many parts each way. */
const PARTS = { ground: 2, "shop-room": 2 };
/** Projected px traced past each part's edge and then trimmed off. */
const OVERLAP = 24;

const NEUTRAL = { sun: [0, 0, 0], sky: [1.05, 1.08, 1.12], horizon: [0.95, 0.93, 0.9], emission: 0 };
const GOLDEN = { sun: [4.3, 2.85, 1.55], sky: [0.36, 0.5, 0.8], horizon: [0.8, 0.66, 0.52], emission: 0 };
const EMITTERS = { sun: [0, 0, 0], sky: [0, 0, 0], horizon: [0, 0, 0], emission: 1 };
/** The shadow's color before alpha. */
const SHADOW_INK = [30, 28, 48];

const clamp01 = (v) => Math.min(1, Math.max(0, v));
/** Filmic tone curve. */
const film = (x) => clamp01((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14));
const srgb = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
const WARMTH = [1.03, 1, 0.95];
const SATURATION = 1.08;

/** Linear light to display color in `out`, 0 to 1 per channel. */
function develop(linear, out) {
  for (let k = 0; k < 3; k++) out[k] = srgb(film(linear[k] * 0.7)) * WARMTH[k];
  const luma = 0.25 * out[0] + 0.65 * out[1] + 0.1 * out[2];
  for (let k = 0; k < 3; k++) out[k] = clamp01(luma + (out[k] - luma) * SATURATION);
  return out;
}

/** Calls `each(source, target)` per pixel, turning the trace the right way up. */
function eachPixel({ width, height }, each) {
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) each(((height - 1 - y) * width + x) * 4, (y * width + x) * 4);
  }
}

/** Halves an image, weighting color by alpha so clear pixels add no fringe. */
function halve(image) {
  const width = image.width / 2;
  const height = image.height / 2;
  const out = new ImageData(width, height);
  const from = image.data;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const color = [0, 0, 0];
      let weight = 0;
      for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const at = ((y * 2 + j) * image.width + x * 2 + i) * 4;
        const alpha = from[at + 3];
        weight += alpha;
        for (let k = 0; k < 3; k++) color[k] += from[at + k] * alpha;
      }
      const at = (y * width + x) * 4;
      for (let k = 0; k < 3; k++) out.data[at + k] = weight ? color[k] / weight : 0;
      out.data[at + 3] = weight / 4;
    }
  }
  return out;
}

/** The shopkeeper's shadow: how much darker the floor is than at a far corner. */
function shadowLayer(golden) {
  const image = new ImageData(golden.width, golden.height);
  const lit = [0, 0, 0];
  const corner = (golden.width * 3 + 3) * 4;
  const open = develop(golden.pixels.subarray(corner, corner + 3), [0, 0, 0]);
  eachPixel(golden, (source, target) => {
    develop(golden.pixels.subarray(source, source + 3), lit);
    const darker = 1 - (lit[0] + lit[1]) / (open[0] + open[1]);
    image.data.set([...SHADOW_INK, 255 * clamp01(darker * 1.15 - 0.03)], target);
  });
  return { shadow: image };
}

/** Base and sun, and glow when `emitters` is given. */
function lightLayers(neutral, golden, emitters, tint) {
  const { width, height } = neutral;
  const layers = { base: new ImageData(width, height), sun: new ImageData(width, height) };
  if (emitters) layers.glow = new ImageData(width, height);
  const flat = [0, 0, 0];
  const lit = [0, 0, 0];
  const dim = [0, 0, 0];
  const glowing = [0, 0, 0];
  eachPixel(neutral, (source, target) => {
    const coverage = neutral.pixels[source + 3];
    develop(neutral.pixels.subarray(source, source + 3), flat);
    develop(golden.pixels.subarray(source, source + 3), lit);
    for (let k = 0; k < 3; k++) {
      layers.base.data[target + k] = 255 * flat[k];
      layers.sun.data[target + k] = 255 * coverage * Math.max(0, lit[k] - flat[k] * tint[k]);
    }
    layers.base.data[target + 3] = 255 * coverage;
    layers.sun.data[target + 3] = 255;
    if (!emitters) return;
    // What the lamps add to a dim room, so lit glass stays lit at any hour.
    for (let k = 0; k < 3; k++) {
      dim[k] = neutral.pixels[source + k] * 0.12;
      glowing[k] = dim[k] + emitters.pixels[source + k] * 1.5;
    }
    develop(dim, flat);
    develop(glowing, lit);
    for (let k = 0; k < 3; k++) layers.glow.data[target + k] = 255 * coverage * Math.max(0, lit[k] - flat[k]);
    layers.glow.data[target + 3] = 255;
  });
  return layers;
}

/** The sprite's layers for one crop, already halved to two pixels per px. */
async function renderPart(name, primitives, crop, layerNames, tint) {
  const res = 4;
  const golden = await trace(primitives, crop, res, SAMPLES, GOLDEN);
  let layers;
  if (name === "shadow") {
    layers = shadowLayer(golden);
  } else {
    const neutral = await trace(primitives, crop, res, SAMPLES, NEUTRAL);
    const emitters = layerNames.includes("glow")
      ? await trace(primitives, crop, res, SAMPLES, EMITTERS)
      : null;
    layers = lightLayers(neutral, golden, emitters, tint);
  }
  return Object.fromEntries(Object.entries(layers).map(([layer, image]) => [layer, halve(image)]));
}

/** The model a sprite is a piece of. */
function modelFor(name) {
  if (name === "actor" || name === "shadow") return actorModel();
  if (/^guest-\d$/.test(name)) return guestModel(Number(name.at(-1)));
  if (name.startsWith("shop-") || name.startsWith("fridge") || name.startsWith("guest-")) {
    return shopModel(name);
  }
  return streetModel();
}

/** Only the named piece is seen. Everything else still casts shadows on it. */
function primitivesFor(name) {
  const { scene, pieces } = modelFor(name);
  const [start, end] = pieces[name];
  scene.primitives.forEach((primitive, i) => {
    if ((i < start || i >= end) && primitive[AT.type] !== TYPE.group) primitive[AT.flag] += UNSEEN;
  });
  return scene.primitives;
}

async function encode(image) {
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  canvas.getContext("2d").putImageData(image, 0, 0);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/webp", QUALITY));
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary);
}

/** Which projected px the sprite paints, one character each: # is solid. */
function mask(image, width, height) {
  const step = image.width / width;
  return Array.from({ length: height }, (_, y) =>
    Array.from({ length: width }, (_, x) => {
      let alpha = 0;
      for (let j = 0; j < step; j++) {
        for (let i = 0; i < step; i++) alpha += image.data[((y * step + j) * image.width + x * step + i) * 4 + 3];
      }
      return alpha / (step * step) >= 128 ? "#" : ".";
    }).join(""),
  );
}

/**
 * Renders one sprite of the table. Returns its WebP files as base64 by layer
 * name, and for a standing person the outline of the figure.
 */
window.renderSprite = async (name, table) => {
  const { crop, layers: layerNames } = table.sprites[name];
  const [left, top, width, height] = crop;
  const hex = Number.parseInt(table.baseTint.slice(1), 16);
  const tint = [16, 8, 0].map((shift) => ((hex >> shift) & 255) / 255);
  const primitives = primitivesFor(name);

  const parts = PARTS[name] ?? 1;
  const whole = Object.fromEntries(
    layerNames.map((layer) => [layer, new ImageData(width * table.scale, height * table.scale)]),
  );
  for (let row = 0; row < parts; row++) {
    for (let column = 0; column < parts; column++) {
      // The part to keep, then the larger area to trace around it.
      const keep = [
        left + Math.round((width * column) / parts),
        top + Math.round((height * row) / parts),
        left + Math.round((width * (column + 1)) / parts),
        top + Math.round((height * (row + 1)) / parts),
      ];
      const traced = [
        Math.max(left, keep[0] - OVERLAP),
        Math.max(top, keep[1] - OVERLAP),
        Math.min(left + width, keep[2] + OVERLAP),
        Math.min(top + height, keep[3] + OVERLAP),
      ];
      const area = [traced[0], traced[1], traced[2] - traced[0], traced[3] - traced[1]];
      const images = await renderPart(name, primitives, area, layerNames, tint);
      const s = table.scale;
      for (const layer of layerNames) {
        const canvas = new OffscreenCanvas(width * s, height * s);
        const context = canvas.getContext("2d");
        context.putImageData(whole[layer], 0, 0);
        context.putImageData(
          images[layer],
          (traced[0] - left) * s, (traced[1] - top) * s,
          (keep[0] - traced[0]) * s, (keep[1] - traced[1]) * s,
          (keep[2] - keep[0]) * s, (keep[3] - keep[1]) * s,
        );
        whole[layer] = context.getImageData(0, 0, width * s, height * s);
      }
    }
  }

  const files = {};
  for (const layer of layerNames) files[layer] = await encode(whole[layer]);
  const standing = name === "actor" || /^guest-\d$/.test(name);
  return { files, figure: standing ? mask(whole.base, width, height) : null };
};
