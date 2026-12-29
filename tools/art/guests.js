/**
 * The shop's guests: adults of the shopkeeper's height and build, without an
 * apron, standing at the origin or sitting on a stool.
 */
import { PALETTE, PERSON_SCALE, scaleFigure, STYLE } from "./models.js";
import { Scene, TYPE, turnZ } from "./scene.js";

/** How the three differ: clothes, hair and build. None of them wears teal. */
const LOOKS = [
  // An older man in a mustard jumper, short grey hair, broad.
  { top: "ochre", legs: "umber", hair: "greyhair", skin: "skin", style: "short", wide: 1.13 },
  // A woman in a brick-red coat, long dark hair, slim.
  { top: "rust", legs: "charcoal", hair: "darkhair", skin: "skin2", style: "long", wide: 0.9 },
  // A young man in a plum jacket and sand trousers, cropped curls.
  { top: "plum", legs: "sand", hair: "auburn", skin: "skin3", style: "curls", wide: 1 },
];

/** The top of the stool a seated guest sits on, in units. */
export const STOOL_TOP = 0.325;

/**
 * A guest with feet, or stool, at the origin, facing `yaw`. Heights are the
 * shopkeeper's before scaling.
 */
function guest(s, yaw, look, seated) {
  const { top, legs, hair, skin, style, wide } = LOOKS[look];
  const forward = [Math.cos(yaw), Math.sin(yaw)];
  const side = [-forward[1], forward[0]];
  const id = s.nextId(8000);
  const turn = turnZ(yaw);
  /** A point by distance ahead, to the side and up. */
  const at = (a, b, z) => [forward[0] * a + side[0] * b, forward[1] * a + side[1] * b, z];
  // Each material is its own object, so a sleeve does not blur into the body.
  const materials = [skin, top, legs, hair, "shoe", "ink"];
  const cloth = (c) => ({ c, id: id + materials.indexOf(c) * 0.1, pat: c === skin ? 0 : 16, rough: 0.7 });
  const part = (a, b, z, rx, ry, rz, c) =>
    s.add(TYPE.ellipsoid, at(a, b, z), turn, [rx, ry, rz], 0, cloth(c));
  const joint = (point, r, c) => s.add(TYPE.ellipsoid, point, turn, r, 0, cloth(c));
  /** Hips 0.6 up standing, on the stool's top seated. */
  const hips = seated ? STOOL_TOP / PERSON_SCALE + 0.065 : 0.6;
  const up = hips - 0.6;

  s.group(() => {
    for (const k of [-1, 1]) {
      // Legs and shoes.
      if (seated) {
        const hip = at(0, k * 0.055, hips);
        const knee = at(0.23, k * 0.072, hips + 0.005);
        s.rod(hip, knee, 0.066, 0.052, cloth(legs));
        joint(knee, [0.052, 0.052, 0.052], legs);
        s.rod(knee, at(0.25, k * 0.074, 0.05), 0.049, 0.035, cloth(legs));
        part(0.278, k * 0.076, 0.03, 0.075, 0.035, 0.034, "shoe");
      } else {
        const step = k * 0.012;
        s.rod(at(0, k * 0.052, 0.6), at(step * 0.4, k * 0.06, 0.32), 0.066, 0.05, cloth(legs));
        s.rod(at(step * 0.4, k * 0.06, 0.33), at(step, k * 0.064, 0.05), 0.049, 0.036, cloth(legs));
        part(step + 0.028, k * 0.066, 0.03, 0.075, 0.035, 0.034, "shoe");
      }
      // Arms: down by the sides, or with the hands in the lap.
      const shoulder = at(0, k * 0.122 * wide, 0.915 + up);
      const elbow = at(seated ? 0.015 : -0.005, k * 0.162 * wide, 0.73 + up);
      const hand = seated ? at(0.15, k * 0.07, hips + 0.085) : at(0.025, k * 0.162 * wide, 0.53);
      joint(shoulder, [0.043, 0.043, 0.043], top);
      s.rod(shoulder, elbow, 0.043, 0.035, cloth(top));
      joint(elbow, [0.035, 0.035, 0.035], top);
      s.rod(elbow, hand, 0.034, 0.026, cloth(top));
      joint(hand, [0.03, 0.025, 0.026], skin);
    }
    part(0, 0, hips, 0.086, 0.112 * wide, 0.1, legs);
    part(0, 0, 0.78 + up, 0.09 * wide, 0.125 * wide, 0.2, top);
    part(0, 0, 0.91 + up, 0.072, 0.142 * wide, 0.058, top);
    // A coat or jumper hangs over the hips.
    s.cylinder(...at(0, 0, 0).slice(0, 2), hips + 0.02, 0.75 + up, 0.11 * wide, 0.105 * wide, cloth(top));

    // Neck, head, nose and eyes.
    const head = 1.095 + up;
    s.rod(at(0, 0, 0.93 + up), at(0.008, 0, 1.03 + up), 0.035, 0.032, cloth(skin));
    part(0.012, 0, head, 0.068, 0.06, 0.082, skin);
    part(0.074, 0, head - 0.01, 0.013, 0.011, 0.016, skin);
    for (const k of [-1, 1]) part(0.075, k * 0.023, head + 0.008, 0.006, 0.0065, 0.0065, "ink");

    if (style === "short") {
      part(-0.016, 0, head + 0.028, 0.07, 0.065, 0.066, hair);
      part(-0.03, 0, head - 0.008, 0.054, 0.066, 0.055, hair);
    } else if (style === "long") {
      part(-0.012, 0, head + 0.025, 0.078, 0.076, 0.078, hair);
      part(-0.042, 0, head - 0.045, 0.055, 0.088, 0.11, hair);
      for (const k of [-1, 1]) part(-0.005, k * 0.058, head - 0.04, 0.045, 0.03, 0.095, hair);
    } else {
      part(-0.016, 0, head + 0.028, 0.07, 0.066, 0.072, hair);
      for (let i = 0; i < 11; i++) {
        const a = i * 2.4;
        const ring = 0.055 * Math.sqrt((i + 0.5) / 11);
        part(-0.018 + Math.cos(a) * ring, Math.sin(a) * ring, head + 0.092 - ring * ring * 9, 0.03, 0.03, 0.03, hair);
      }
      part(-0.04, 0, head - 0.006, 0.048, 0.064, 0.05, hair);
    }
  });
}

/** Guest `look` of 0 to 2, sitting or standing, facing `yaw`, at (x, y). */
export function addGuest(s, look, { seated = false, x = 0, y = 0, yaw = Math.PI / 4 } = {}) {
  const start = s.primitives.length;
  guest(s, yaw, look, seated);
  scaleFigure(s, start, PERSON_SCALE, x, y);
}

/** A standing guest at the origin, over a floor that lights them from below. */
export function guestModel(look) {
  const s = new Scene(PALETTE, STYLE);
  addGuest(s, look);
  const floor = s.primitives.length;
  s.box(-6, -6, -0.3, 6, 6, 0, { c: "pave" }, 0.005);
  return { scene: s, pieces: { [`guest-${look}`]: [0, floor], floor: [floor, floor + 1] } };
}
