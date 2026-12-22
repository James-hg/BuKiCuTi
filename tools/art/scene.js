/**
 * A scene as a flat list of primitives for the path tracer. World units are
 * tiles: x east, y south, z up, seen by the same camera as the game.
 */

/** Floats per primitive. The tracer reads them as six RGBA texels. */
export const STRIDE = 24;
/** Offsets into a primitive. */
export const AT = { type: 3, emission: 15, flag: 22 };
export const TYPE = { box: 0, cylinder: 1, ellipsoid: 2, group: 3 };
/** Added to a flag to hide a primitive from the camera. It still casts shadows. */
export const UNSEEN = 4;

const UPRIGHT = [0, 0, 0, 1];
export const turnX = (a) => [Math.sin(a / 2), 0, 0, Math.cos(a / 2)];
export const turnY = (a) => [0, Math.sin(a / 2), 0, Math.cos(a / 2)];
export const turnZ = (a) => [0, 0, Math.sin(a / 2), Math.cos(a / 2)];
/** Turns by `b`, then by `a`. */
export const compose = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];

/** Repeatable 0–1 noise, so every render grows the same trees and leaves. */
export const rnd = (i, k = 0) => {
  const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/** An sRGB hex color in linear light. */
const linear = (hex) =>
  [16, 8, 0].map((shift) => {
    const c = ((hex >> shift) & 255) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });

export class Scene {
  /** `style.round` scales every box's corner radius. */
  constructor(palette, style) {
    this.palette = palette;
    this.style = style;
    this.primitives = [];
    this.count = 0;
  }

  /**
   * `material` names palette colors `c` and `c2` (the pattern's second color)
   * with optional `pat`, `em`, `spec`, `rough`, `flag` and object `id`.
   */
  add(type, center, turn, size, radius, material) {
    const color = linear(this.palette[material.c]);
    const second = linear(this.palette[material.c2 ?? material.c]);
    this.count++;
    this.primitives.push([
      ...center, type, ...turn, ...size, radius,
      ...color, material.em || 0,
      ...second, material.pat || 0,
      material.spec || 0, material.rough ?? 0.5, material.flag || 0, material.id || this.count,
    ]);
  }

  /** A new object id above `base`. Edges are kept sharp between objects. */
  nextId(base) {
    return ++this.count + base;
  }

  /** A box from corner to corner with rounded edges. */
  box(x0, y0, z0, x1, y1, z1, material, round = 0.02, turn = UPRIGHT) {
    const half = [(x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2];
    const radius = Math.max(0.003, Math.min(round * this.style.round, Math.min(...half) * 0.95));
    const center = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2];
    this.add(TYPE.box, center, turn, half.map((v) => v - radius), radius, material);
  }

  /** An upright cylinder or cone, radius `r0` at the bottom and `r1` at the top. */
  cylinder(x, y, z0, z1, r0, r1, material) {
    const size = [r0, r1, (z1 - z0) / 2];
    this.add(TYPE.cylinder, [x, y, (z0 + z1) / 2], UPRIGHT, size, 0, material);
  }

  /** A cylinder between two points. */
  rod(a, b, r0, r1, material) {
    const delta = b.map((v, i) => v - a[i]);
    const length = Math.hypot(...delta);
    const unit = delta.map((v) => v / length);
    const w = 1 + unit[2];
    let turn = [1, 0, 0, 0];
    if (w >= 1e-4) {
      turn = [-unit[1], unit[0], 0, w];
      const size = Math.hypot(...turn);
      turn = turn.map((v) => v / size);
    }
    const middle = a.map((v, i) => (v + b[i]) / 2);
    this.add(TYPE.cylinder, middle, turn, [r0, r1, length / 2], 0, material);
  }

  ellipsoid(x, y, z, rx, ry, rz, material, turn = UPRIGHT) {
    this.add(TYPE.ellipsoid, [x, y, z], turn, [rx, ry, rz], 0, material);
  }

  /** A ragged ellipsoid: `frequency` sets the size of the gaps cut out of it. */
  leaf(x, y, z, a, b, c, material, turn = UPRIGHT, frequency = 26) {
    const leaf = { pat: 10, rough: 0.6, ...material };
    this.add(TYPE.ellipsoid, [x, y, z], turn, [a, b, c], frequency, leaf);
  }

  /**
   * Puts a bounding sphere ahead of what `build` adds, so a ray that misses the
   * sphere skips all of it.
   */
  group(build) {
    const start = this.primitives.length;
    this.primitives.push(null);
    build();
    const members = this.primitives.slice(start + 1);
    const reach = members.map((p) => {
      const [a, b, c, radius] = [p[8], p[9], p[10], p[11]];
      if (p[AT.type] === TYPE.box) return Math.hypot(a, b, c) + radius;
      if (p[AT.type] === TYPE.cylinder) return Math.hypot(Math.max(a, b), c);
      return Math.max(a, b, c);
    });
    const low = [Infinity, Infinity, Infinity];
    const high = [-Infinity, -Infinity, -Infinity];
    members.forEach((p, i) => {
      for (let k = 0; k < 3; k++) {
        low[k] = Math.min(low[k], p[k] - reach[i]);
        high[k] = Math.max(high[k], p[k] + reach[i]);
      }
    });
    const center = low.map((v, k) => (v + high[k]) / 2);
    const radius = Math.max(
      ...members.map((p, i) => Math.hypot(p[0] - center[0], p[1] - center[1], p[2] - center[2]) + reach[i]),
    );
    const sphere = new Array(STRIDE).fill(0);
    sphere.splice(0, 10, ...center, TYPE.group, ...UPRIGHT, radius, members.length);
    this.primitives[start] = sphere;
  }
}
