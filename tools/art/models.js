/**
 * The street and the shopkeeper at the game's own coordinates, in the named
 * pieces that become sprites. Footprints must match content/scenes.ts, and the
 * door frame must match DOOR_FRAME in renderer/restaurant.ts.
 */
import { AT, compose, rnd, Scene, TYPE, turnX, turnY, turnZ } from "./scene.js";

/** Projected px per unit of height. */
export const PX_PER_UNIT = 58.788;
/** How tall the restaurant's walls stand, in units. */
const WALL = 1.75;
/** Box corner radii, as a multiple of what each box asks for. */
export const STYLE = { round: 0.6 };
/** The restaurant's windows and lanterns. */
export const WINDOW_EMISSION = 0.75;
const LAMP_EMISSION = 1.6;

/** Named colors, shared with the shop in shop.js. */
export const PALETTE = {
  ink: 0x1c1b1c, shoe: 0x26211f, skin: 0xc98d68, hair: 0x241a17, gold: 0xb98f45, gold2: 0xb0884c,
  leafd: 0x16261a, slab: 0x8c7a66, pave: 0xb7b0a4, pave2: 0xa59e92, wood: 0x95683f, wood2: 0x6d482c,
  kerb: 0xc4beb2, road: 0x57575a, road2: 0x45464a, water: 0x1d4a56, water2: 0x32697a, line: 0xd9d5ca,
  lane: 0xc7a14e, grass: 0x5f7639, leaf1: 0x2f5030, leaf2: 0x41663a, leaf3: 0x5f8044, trunk: 0x54402f,
  flower: 0x8276b0, flower2: 0xc793b0, brick: 0x9c4a36, mortar: 0xb0a08c, stone: 0xcdc4b4,
  roof: 0x7b7a7c, leafall: 0xb0762f, leafall2: 0x8f4a24, steel: 0xb7bbbe, steel2: 0x878d91,
  glass: 0x64808a, trim: 0x1f5552, window: 0xf2c47c, window2: 0x6e4a2c, door: 0x1e6661,
  door2: 0x174f4c, mat: 0x5e4431, awning: 0xa3322e, awning2: 0xe6dcc8, sign: 0x3e291e,
  signface: 0xe9d9b4, slate: 0x33383c, lantern: 0xf6c985, lantern2: 0xc8432c, post: 0x24403f,
  hull: 0xe0ded6, shirt: 0xe6dcc8, apron: 0x1f6a64, trouser: 0x39404e,
  // Only in the shop.
  plank: 0xa17852, plank2: 0x8e6544, wall: 0xdfd0b2, wains: 0x7b4e2d, wains2: 0x4b2e1b,
  tile: 0xc5d2c8, cab: 0x8a5b35, cab2: 0x9b6b41, top: 0xd2c9b9, hob: 0x2a2b2f, copper: 0xb3663a,
  fridge: 0xa3aaac, liner: 0xe9ecea, lamp: 0xfff1d6, table: 0x86502d, broth: 0xb0301c,
  broth2: 0xe4cf9c, pic1: 0xd9cdb0, pic2: 0x2e6470, pic3: 0x4f7558, pot: 0x9d5a3b, soil: 0x3a2a20,
  mush: 0xd8c8ab, meat: 0xa3403a, meat2: 0xd79c8e, plate: 0xe6dfd2,
  pallet: 0xc69c69, pallet2: 0x9c7446, card: 0xc0915c, card2: 0x9a6c3e, tape: 0xe2cf9f,
  // Only on guests.
  ochre: 0xc08a2e, rust: 0xa8402f, plum: 0x73406a, umber: 0x4d392b, charcoal: 0x34333c,
  sand: 0xb59a70, greyhair: 0xaba49a, darkhair: 0x2e1a14, auburn: 0x1d1512, skin2: 0xdda883,
  skin3: 0x8a5838,
  // What comes and goes in the shop, and the handbook.
  paper: 0xece0c2, stock: 0xd59a3c, stain: 0x8c3a1c, cabbage: 0xb9cf8a, signgreen: 0x3c7a38,
};

/**
 * A lit paper lantern with dark caps. It gives no shadow of its own, and no
 * light to what is around it unless `cast` sets how strongly it shines.
 */
export function lantern(s, x, y, z, r, c = "lantern", cast = 0) {
  s.ellipsoid(x, y, z, r, r, r * 1.25, { c, em: cast || LAMP_EMISSION, flag: cast ? 0 : 1 });
  s.cylinder(x, y, z + r * 1.05, z + r * 1.3, r * 0.4, r * 0.4, { c: "ink" });
  s.cylinder(x, y, z - r * 1.3, z - r * 1.05, r * 0.4, r * 0.4, { c: "ink" });
}

/** A cedar `height` units tall: a trunk, a dark core and rings of boughs. */
function cedar(s, x, y, height, variant) {
  const id = s.nextId(5000);
  const greens = ["leaf1", "leaf2", "leaf1", "leaf3"];
  s.group(() => {
    s.cylinder(x, y, 0, height * 0.9, 0.07, 0.015, { c: "trunk", pat: 12 });
    s.cylinder(x, y, height * 0.2, height * 0.93, height * 0.105, 0.01, { c: "leafd", id });
    const rings = 11;
    for (let k = 0; k < rings; k++) {
      const t = k / (rings - 1);
      const z = height * (0.17 + 0.76 * t);
      const radius = height * 0.235 * Math.pow(1 - t, 0.8) + 0.035;
      const boughs = Math.max(4, Math.round(10 - 6 * t));
      for (let j = 0; j < boughs; j++) {
        const a = ((j + rnd(k, variant)) / boughs) * 6.283 + k * 0.7;
        const length = radius * (0.8 + 0.35 * rnd(j + k * 13, variant + 1));
        const droop = 0.38 + 0.2 * rnd(j, k);
        s.leaf(
          x + Math.cos(a) * length * 0.55, y + Math.sin(a) * length * 0.55, z - length * 0.18,
          length * 0.55, length * 0.25, height * 0.026 + 0.018,
          { c: greens[(j + k + variant) % 4], id }, compose(turnZ(a), turnY(droop)),
        );
      }
    }
    s.leaf(x, y, height * 0.97, 0.035, 0.035, height * 0.06, { c: "leaf2", id });
  });
}

/** A low shrub, with or without flowers. */
function bush(s, x, y, size, flowers) {
  const id = s.nextId(5000);
  s.group(() => {
    for (let i = 0; i < 15; i++) {
      const a = i * 2.4;
      const r = 0.25 * size * Math.sqrt(i / 15);
      const z = (0.24 - (0.5 * r * r) / size) * size;
      const c = ["leaf1", "leaf2", "leaf3"][i % 3];
      s.leaf(x + Math.cos(a) * r, y + Math.sin(a) * r, z, 0.11 * size, 0.11 * size, 0.09 * size, { c, id }, undefined, 34);
    }
    s.ellipsoid(x, y, 0.12 * size, 0.24 * size, 0.24 * size, 0.14 * size, { c: "leafd", id });
    if (!flowers) return;
    for (let i = 0; i < 11; i++) {
      const a = i * 2.4 + 0.5;
      const r = 0.25 * size * Math.sqrt((i + 0.4) / 11);
      const z = (0.335 - (0.55 * r * r) / size) * size;
      const c = i % 3 ? "flower" : "flower2";
      s.leaf(x + Math.cos(a) * r, y + Math.sin(a) * r, z, 0.055 * size, 0.055 * size, 0.045 * size, { c, id }, undefined, 60);
    }
  });
}

/** The ground and everything flat on it, the quay, the water and the verge. */
function ground(s) {
  s.box(-0.9, 2, -0.35, 16, 12, -0.06, { c: "slab" }, 0.02);
  s.box(0, 3, -0.07, 16, 11, 0, { c: "pave", c2: "pave2", pat: 3 }, 0.005);
  s.box(0, 2, -0.07, 16, 3, 0, { c: "wood", c2: "wood2", pat: 11 }, 0.005);
  s.box(-0.02, 10.93, -0.07, 16, 11.05, 0.03, { c: "kerb" }, 0.015);
  s.box(-0.02, 11.05, -0.07, 16, 12, -0.02, { c: "road", pat: 9, c2: "road2" }, 0.005);
  s.box(0, 0, -0.35, 16, 2, -0.16, { c: "water", c2: "water2", pat: 5, spec: 0.22, rough: 0.08 }, 0.01);
  // Crosswalk and lane marks.
  for (let i = 0; i < 3; i++) s.box(7.7, 11.16 + i * 0.29, -0.03, 9.3, 11.3 + i * 0.29, -0.005, { c: "line" }, 0.004);
  for (let x = 0.3; x < 15.6; x += 1.1) {
    if (x < 6.8 || x > 9.4) s.box(x, 11.5, -0.03, x + 0.5, 11.56, -0.008, { c: "lane" }, 0.004);
  }
  // The verge west of the block, mooring posts, stones and shrubs.
  s.box(-0.9, 2, -0.05, -0.01, 12, 0.06, { c: "grass", c2: "leaf2", pat: 9 }, 0.03);
  for (const x of [0.3, 2.4, 4.5, 6.6, 8.7, 10.8, 12.9, 15.3]) s.cylinder(x, 2.02, -0.3, 0.24, 0.07, 0.065, { c: "wood2" });
  for (const [x, y, r] of [[-0.6, 2.5, 0.18], [-0.35, 2.25, 0.13]]) s.ellipsoid(x, y, 0.05, r, r * 0.8, r * 0.7, { c: "stone" });
  bush(s, -0.5, 10.6, 0.9, true);
  bush(s, -0.5, 5.5, 0.7, false);
  // A drain cover, and fallen leaves over the pavement and road.
  s.cylinder(4.5, 9.5, 0, 0.006, 0.2, 0.2, { c: "steel2", spec: 0.15 });
  s.cylinder(4.5, 9.5, 0.004, 0.008, 0.16, 0.16, { c: "slate", pat: 9, c2: "steel2" });
  for (let i = 0; i < 34; i++) {
    const x = 0.3 + rnd(i, 1) * 15.2;
    const y = 7.6 + rnd(i, 2) * 4;
    const c = i % 2 ? "leafall" : "leafall2";
    s.add(TYPE.ellipsoid, [x, y, 0.004 - (y > 11 ? 0.022 : 0)], turnZ(i), [0.035, 0.018, 0.006], 0, { c, id: 7000 });
  }
  // The door mat on the approach cell.
  s.box(8.12, 7.16, -0.01, 8.88, 7.62, 0.02, { c: "mat" }, 0.008);
  s.box(8.22, 7.23, 0, 8.78, 7.55, 0.026, { c: "gold2" }, 0.006);
}

/** The restaurant on x 5–11, y 3–7, with its storefront on the south wall. */
function restaurant(s) {
  s.box(5, 3, 0, 11, 7, WALL, { c: "brick", c2: "mortar", pat: 1 }, 0.012);
  s.box(4.96, 2.96, 0, 11.04, 7.04, 0.13, { c: "stone" }, 0.02);

  // Roof, parapet and rooftop fittings.
  s.box(5.12, 3.12, WALL - 0.02, 10.88, 6.88, WALL + 0.02, { c: "roof", c2: "leafall", pat: 13 }, 0.005);
  for (const [x0, y0, x1, y1] of [[4.94, 6.86, 11.06, 7.06], [4.94, 2.94, 11.06, 3.14], [4.94, 2.94, 5.14, 7.06], [10.86, 2.94, 11.06, 7.06]]) {
    s.box(x0, y0, WALL - 0.06, x1, y1, WALL + 0.14, { c: "stone" }, 0.025);
  }
  s.box(6.9, 3.9, WALL, 7.8, 4.7, WALL + 0.42, { c: "steel" }, 0.04);
  for (let i = 0; i < 4; i++) s.box(7, 4.69, WALL + 0.1 + i * 0.07, 7.7, 4.72, WALL + 0.125 + i * 0.07, { c: "ink" }, 0.003);
  s.cylinder(7.35, 4.3, WALL + 0.42, WALL + 0.45, 0.26, 0.26, { c: "steel2" });
  s.box(8.9, 4.2, WALL, 10, 5.1, WALL + 0.12, { c: "stone" }, 0.02);
  s.box(9, 4.3, WALL + 0.1, 9.9, 5, WALL + 0.135, { c: "glass" }, 0.01);
  s.cylinder(10.3, 6.2, WALL, WALL + 0.3, 0.1, 0.1, { c: "steel2" });
  s.cylinder(10.3, 6.2, WALL + 0.3, WALL + 0.36, 0.15, 0.13, { c: "steel" });
  s.cylinder(5.7, 5.9, WALL, WALL + 0.22, 0.08, 0.08, { c: "steel2" });
  s.box(5.6, 3.7, WALL, 6.3, 4.3, WALL + 0.09, { c: "steel2" }, 0.02);
  s.rod([7.8, 4.3, WALL + 0.06], [8.9, 4.6, WALL + 0.06], 0.03, 0.03, { c: "steel2" });

  // Two lamplit windows with mullions and a sill.
  for (const [a, b] of [[5.35, 7.7], [9.55, 10.75]]) {
    s.box(a - 0.06, 6.98, 0.38, b + 0.06, 7.05, 1.2, { c: "trim" }, 0.015);
    s.box(a, 7, 0.44, b, 7.06, 1.14, { c: "window", c2: "window2", pat: 14, em: WINDOW_EMISSION }, 0.005);
    const panes = Math.round((b - a) / 0.62);
    for (let i = 1; i < panes; i++) {
      const x = a + ((b - a) * i) / panes;
      s.box(x - 0.02, 7.03, 0.42, x + 0.02, 7.085, 1.16, { c: "trim" }, 0.006);
    }
    s.box(a - 0.1, 7, 0.33, b + 0.1, 7.16, 0.39, { c: "stone" }, 0.015);
  }

  // The door, inside the frame the game outlines: 0.08 to 0.92, 84 px high.
  s.box(8.08, 6.98, 0, 8.92, 7.08, 84 / PX_PER_UNIT, { c: "stone" }, 0.02);
  s.box(8.16, 7.02, 0.02, 8.84, 7.115, 1.36, { c: "door" }, 0.015);
  s.box(8.25, 7.09, 0.72, 8.75, 7.13, 1.26, { c: "window", em: WINDOW_EMISSION }, 0.006);
  s.box(8.48, 7.1, 0.7, 8.52, 7.145, 1.28, { c: "door" }, 0.006);
  s.box(8.23, 7.1, 0.97, 8.77, 7.145, 1.01, { c: "door" }, 0.006);
  s.box(8.25, 7.09, 0.14, 8.75, 7.13, 0.58, { c: "door2" }, 0.01);
  s.ellipsoid(8.79, 7.15, 0.66, 0.035, 0.035, 0.035, { c: "gold", spec: 0.4 });

  // Striped awning with a scalloped hem.
  const stripes = 12;
  const [from, to] = [5.18, 7.92];
  for (let i = 0; i < stripes; i++) {
    const x = from + ((to - from) * i) / stripes;
    const next = from + ((to - from) * (i + 1)) / stripes;
    const c = i % 2 ? "awning" : "awning2";
    s.box(x, 7, 1.36, next - 0.002, 7.62, 1.4, { c, id: 990 + (i % 2) }, 0.008, turnX(-0.5));
    s.ellipsoid((x + next) / 2, 7.57, 1.235, (next - x) / 2, 0.02, 0.07, { c });
  }

  // Sign with a hotpot mark, lanterns and the wall lamp.
  s.box(9.5, 7.02, 1.33, 10.8, 7.1, 1.62, { c: "sign" }, 0.03);
  s.box(9.56, 7.08, 1.37, 10.74, 7.115, 1.58, { c: "signface" }, 0.01);
  s.box(9.98, 7.1, 1.41, 10.32, 7.14, 1.48, { c: "sign" }, 0.03);
  for (let i = 0; i < 3; i++) s.box(10.05 + i * 0.08, 7.1, 1.5, 10.075 + i * 0.08, 7.135, 1.555, { c: "sign" }, 0.008);
  for (const x of [5.6, 6.4, 7.2]) lantern(s, x, 7.42, 1.02, 0.085, "lantern2");
  lantern(s, 9.22, 7.2, 1.12, 0.08);
  s.box(9.2, 7.05, 1.24, 9.24, 7.22, 1.26, { c: "ink" }, 0.004);

  // East wall: two windows, a downpipe and a meter box.
  for (const y of [3.7, 5]) {
    s.box(10.98, y, 0.6, 11.06, y + 0.8, 1.25, { c: "stone" }, 0.015);
    s.box(11, y + 0.07, 0.67, 11.08, y + 0.73, 1.18, { c: "glass" }, 0.005);
    s.box(11.05, y + 0.38, 0.65, 11.1, y + 0.42, 1.2, { c: "stone" }, 0.005);
  }
  s.rod([11.08, 6.65, 0], [11.08, 6.65, WALL], 0.035, 0.035, { c: "steel2" });
  s.box(11, 6.05, 0.55, 11.12, 6.35, 0.95, { c: "steel" }, 0.02);
}

/** The small white ferry on the water. */
function ferry(s) {
  const hull = { c: "hull" };
  s.box(10.6, 0.45, -0.16, 13.1, 1.45, 0.2, hull, 0.12);
  s.box(10.62, 0.47, -0.03, 13.08, 1.47, 0.04, { c: "door" }, 0.03);
  s.box(10.95, 0.6, 0.2, 12.7, 1.3, 0.55, hull, 0.05);
  for (let x = 11.1; x < 12.6; x += 0.27) s.box(x, 1.28, 0.31, x + 0.16, 1.315, 0.46, { c: "glass" }, 0.005);
  for (const y of [0.72, 1]) s.box(12.68, y, 0.31, 12.715, y + 0.18, 0.46, { c: "glass" }, 0.005);
  s.box(11.3, 0.7, 0.55, 12.2, 1.2, 0.82, hull, 0.05);
  s.box(11.25, 0.65, 0.82, 12.25, 1.25, 0.87, { c: "door" }, 0.02);
  s.cylinder(12.42, 0.95, 0.55, 1.02, 0.11, 0.1, { c: "awning" });
  s.cylinder(12.42, 0.95, 0.92, 1.03, 0.115, 0.115, { c: "ink" });
}

/** The plank dock, its posts and the harbour lamp. */
function pier(s) {
  s.box(13.7, 0.35, 0.03, 14.9, 2, 0.16, { c: "wood", c2: "wood2", pat: 11 }, 0.01);
  for (const [x, y] of [[14.8, 0.45], [13.8, 1.85], [14.8, 1.85]]) s.cylinder(x, y, -0.3, 0.45, 0.07, 0.065, { c: "wood2" });
  s.cylinder(13.9, 0.55, 0.16, 1.15, 0.03, 0.026, { c: "post" });
  lantern(s, 13.9, 0.55, 1.26, 0.1);
  s.cylinder(13.9, 0.55, 1.37, 1.47, 0.15, 0.02, { c: "post" });
}

/**
 * The whole street. `pieces` maps each sprite to its range of primitives, so
 * one piece can be seen while all the others only cast shadows on it.
 */
export function streetModel() {
  const s = new Scene(PALETTE, STYLE);
  const pieces = {};
  const piece = (name, build) => {
    const start = s.primitives.length;
    build();
    pieces[name] = [start, s.primitives.length];
  };
  piece("ground", () => ground(s));
  piece("restaurant", () => restaurant(s));
  piece("cedar-north", () => cedar(s, -0.45, 4.2, 2.3, 0));
  piece("cedar-middle", () => cedar(s, -0.5, 6.6, 2.7, 1));
  piece("cedar-south", () => cedar(s, -0.4, 9, 2.2, 2));
  piece("ferry", () => ferry(s));
  piece("pier", () => pier(s));
  return { scene: s, pieces };
}

/** The shopkeeper standing at the origin, facing `yaw`, apron on and hair up. */
function person(s, yaw) {
  const forward = [Math.cos(yaw), Math.sin(yaw)];
  const side = [-forward[1], forward[0]];
  const id = s.nextId(8000);
  const turn = turnZ(yaw);
  /** A point by distance ahead, to the side and up. */
  const at = (a, b, z) => [forward[0] * a + side[0] * b, forward[1] * a + side[1] * b, z];
  // Each material is its own object, so a sleeve does not blur into the apron.
  const cloth = (c) => ({ c, id: id + c.length * 0.1, pat: c === "skin" ? 0 : 16, rough: 0.7 });
  const part = (a, b, z, rx, ry, rz, c) =>
    s.add(TYPE.ellipsoid, at(a, b, z), turn, [rx, ry, rz], 0, cloth(c));
  const joint = (point, r, c) => s.add(TYPE.ellipsoid, point, turn, r, 0, cloth(c));

  s.group(() => {
    for (const k of [-1, 1]) {
      // Legs and shoes, one foot a little ahead.
      const step = k * 0.035;
      s.rod(at(0, k * 0.05, 0.6), at(step * 0.4, k * 0.058, 0.32), 0.064, 0.048, cloth("trouser"));
      s.rod(at(step * 0.4, k * 0.058, 0.33), at(step, k * 0.06, 0.05), 0.047, 0.034, cloth("trouser"));
      part(step + 0.028, k * 0.062, 0.03, 0.075, 0.034, 0.034, "shoe");
      // Arms hanging, one hand forward.
      const shoulder = at(0, k * 0.125, 0.93);
      const elbow = at(-0.01, k * 0.158, 0.73);
      const hand = at(k > 0 ? 0.13 : 0.05, k * 0.13, k > 0 ? 0.68 : 0.54);
      joint(shoulder, [0.043, 0.043, 0.043], "shirt");
      s.rod(shoulder, elbow, 0.04, 0.032, cloth("shirt"));
      joint(elbow, [0.032, 0.032, 0.032], "shirt");
      s.rod(elbow, hand, 0.031, 0.024, cloth("shirt"));
      joint(hand, [0.03, 0.024, 0.024], "skin");
    }
    part(0, 0, 0.6, 0.085, 0.112, 0.1, "trouser");
    part(0, 0, 0.78, 0.086, 0.122, 0.2, "shirt");
    part(0, 0, 0.92, 0.07, 0.135, 0.055, "shirt");
    // Apron: skirt, bib and neck straps.
    s.cylinder(...at(0.004, 0, 0).slice(0, 2), 0.36, 0.75, 0.128, 0.108, cloth("apron"));
    part(0.036, 0, 0.79, 0.07, 0.098, 0.135, "apron");
    for (const k of [-1, 1]) s.rod(at(0.055, k * 0.05, 0.87), at(0, k * 0.05, 0.965), 0.008, 0.008, cloth("apron"));
    // Neck, head, nose, hair and bun, eyes.
    s.rod(at(0, 0, 0.93), at(0.008, 0, 1.03), 0.034, 0.031, cloth("skin"));
    part(0.012, 0, 1.095, 0.066, 0.058, 0.082, "skin");
    part(0.072, 0, 1.085, 0.013, 0.011, 0.016, "skin");
    part(-0.014, 0, 1.118, 0.072, 0.067, 0.078, "hair");
    part(-0.03, 0, 1.08, 0.056, 0.066, 0.07, "hair");
    part(-0.075, 0, 1.165, 0.034, 0.034, 0.034, "hair");
    for (const k of [-1, 1]) part(0.073, k * 0.022, 1.103, 0.006, 0.0065, 0.0065, "ink");
  });
}

/** Keeps a person's painted height within 62 px above the feet. */
export const PERSON_SCALE = 0.84;

/**
 * Scales the primitives from `start` on about the origin, then moves them by
 * (x, y) along the floor.
 */
export function scaleFigure(s, start, scale, x = 0, y = 0) {
  for (const p of s.primitives.slice(start)) {
    for (const i of [0, 1, 2, 8]) p[i] *= scale;
    p[0] += x;
    p[1] += y;
    // A group's ninth value is its member count, so only its radius scales.
    if (p[AT.type] === TYPE.group) continue;
    p[9] *= scale;
    p[10] *= scale;
    if (p[AT.type] === TYPE.box) p[11] *= scale;
  }
}

/**
 * The shopkeeper with feet at (0,0), over a floor that catches the shadow. The
 * two are separate pieces: `actor` is the figure, `shadow` the floor.
 */
export function actorModel() {
  const s = new Scene(PALETTE, STYLE);
  person(s, Math.PI / 4);
  scaleFigure(s, 0, PERSON_SCALE);
  const floor = s.primitives.length;
  s.box(-6, -6, -0.3, 6, 6, 0, { c: "pave" }, 0.005);
  return { scene: s, pieces: { actor: [0, floor], shadow: [floor, floor + 1] } };
}
