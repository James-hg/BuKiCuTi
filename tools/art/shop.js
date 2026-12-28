/**
 * The restaurant's inside at the game's own coordinates, roof off, in the named
 * pieces that become sprites. Footprints must match content/scenes.ts, every
 * piece must stay inside its boxes in PIECES of renderer/kitchen.ts, and the
 * fridge's front is where the game outlines it.
 */
import { addGuest, STOOL_TOP } from "./guests.js";
import { lantern, PALETTE, PX_PER_UNIT, STYLE, WINDOW_EMISSION } from "./models.js";
import { compose, rnd, Scene, turnX, turnZ } from "./scene.js";

/** How tall the walls stand, and with their coping: 80 projected px. */
const WALL = 1.27;
const COPING = 1.36;
/** Wall and sill thickness. */
const THICK = 0.16;
/** Height of the boarded panelling. */
const PANELLING = 0.5;
/** Heights of the furniture's tops. */
const COUNTER = 0.5;
const ISLAND = 0.48;
const TABLE = 0.44;
const FRIDGE = 80 / PX_PER_UNIT;
const EXIT = 72 / PX_PER_UNIT;
/** The middle of the west stool, as guestPlaces.seat in content/scenes.ts. */
const SEAT = { x: 1.21, y: 3 };
/** How far the fridge's doors swing. */
const DOOR_SWING = (100 * Math.PI) / 180;

/** A pot of trailing leaves standing at (x,y,z), its back to the north wall. */
function vine(s, x, y, z, along = "x") {
  const id = s.nextId(5000);
  s.group(() => {
    s.cylinder(x, y, z, z + 0.13, 0.065, 0.09, { c: "pot" });
    s.cylinder(x, y, z + 0.12, z + 0.135, 0.075, 0.075, { c: "soil" });
    for (let i = 0; i < 34; i++) {
      // The first leaves mound over the rim. The rest hang in three trails.
      const mound = i < 13;
      const a = i * 2.4;
      const trail = (i % 3) - 1;
      const drop = Math.floor((i - 13) / 3) * 0.058;
      const side = mound ? Math.cos(a) * 0.09 : trail * 0.085 + (rnd(i, 1) - 0.5) * 0.05;
      const out = mound ? Math.sin(a) * 0.075 : 0.09 + rnd(i, 2) * 0.03;
      const up = mound ? 0.17 + rnd(i, 3) * 0.07 : 0.13 - drop * (trail ? 0.8 : 1.15);
      const [px, py] = along === "x" ? [x + side, y + out] : [x + out, y + side];
      const c = ["leaf2", "leaf3", "leaf1"][i % 3];
      s.leaf(px, py, z + up, 0.052, 0.04, 0.034, { c, id }, compose(turnZ(a), turnX(0.5)), 40);
    }
  });
}

/** A bowl or dish: narrow foot, wide rim. */
function dish(s, x, y, z, radius, height, c = "plate") {
  s.cylinder(x, y, z, z + height, radius * 0.65, radius, { c });
}

/** Floor, walls, all that hangs on them, the slab, the sills and the mat. */
function room(s) {
  s.box(-THICK, -THICK, -0.28, 10 + THICK, 8 + THICK, -0.05, { c: "slab" }, 0.03);
  s.box(0, 0, -0.06, 10, 8, 0, { c: "plank", c2: "plank2", pat: 2 }, 0.005);

  // Brick walls, bare at their cut ends, under a stone coping.
  const brick = { c: "brick", c2: "mortar", pat: 1 };
  s.box(-THICK, -THICK, -0.05, 10, 0, WALL, brick, 0.005);
  s.box(-THICK, 0, -0.05, 0, 8, WALL, brick, 0.005);
  s.box(-THICK - 0.02, -THICK - 0.02, WALL, 10.02, 0.035, COPING, { c: "stone" }, 0.02);
  s.box(-THICK - 0.02, -THICK - 0.02, WALL, 0.035, 8.02, COPING, { c: "stone" }, 0.02);
  // Plaster over boards, leaving the brick showing behind the stove and by the door.
  const boards = { c: "wains", c2: "wains2", pat: 6 };
  for (const [from, to] of [[0, 5.85], [8.15, 10]]) {
    s.box(from, 0, 0, to, 0.015, WALL, { c: "wall" }, 0.003);
    s.box(from, 0, 0, to, 0.035, PANELLING, boards, 0.004);
    s.box(from, 0, PANELLING, to, 0.06, PANELLING + 0.045, { c: "wood" }, 0.01);
  }
  s.box(0, 0, 0, 0.015, 7.1, WALL, { c: "wall" }, 0.003);
  s.box(0, 0, 0, 0.035, 7.1, PANELLING, boards, 0.004);
  s.box(0, 0, PANELLING, 0.06, 7.1, PANELLING + 0.045, { c: "wood" }, 0.01);

  northWall(s);
  westWall(s);

  // Low sills on the two open sides, broken at the doorway.
  s.box(0, 8, -0.05, 2.2, 8 + THICK, 0.12, { c: "stone" }, 0.02);
  s.box(3, 8, -0.05, 10 + THICK, 8 + THICK, 0.12, { c: "stone" }, 0.02);
  s.box(10, 0, -0.05, 10 + THICK, 8 + THICK, 0.12, { c: "stone" }, 0.02);
  s.box(2.18, 7.97, -0.05, 3.02, 8 + THICK, 0.015, { c: "stone" }, 0.01);
  // The mat on the cell the player arrives on.
  s.box(2.12, 6.14, -0.01, 2.88, 6.86, 0.02, { c: "mat" }, 0.008);
  s.box(2.22, 6.24, 0, 2.78, 6.76, 0.026, { c: "gold2" }, 0.006);
}

/** Behind the kitchen: plants, tiles, the crockery shelf and the hood. */
function northWall(s) {
  s.box(0.85, 0, 0.8, 2.45, 0.24, 0.835, { c: "wood" }, 0.01);
  vine(s, 1.2, 0.13, 0.835);
  vine(s, 2.1, 0.13, 0.835);

  s.box(3, 0, 0.4, 5.85, 0.045, 0.85, { c: "tile", c2: "mortar", pat: 7 }, 0.004);
  s.box(3.2, 0, 0.86, 5.6, 0.24, 0.895, { c: "wood" }, 0.01);
  for (const [x, count] of [[3.45, 4], [3.85, 3]]) {
    for (let i = 0; i < count; i++) dish(s, x, 0.13, 0.895 + i * 0.042, 0.1, 0.036);
  }
  for (const [x, c] of [[4.3, "awning"], [4.6, "leaf3"], [4.9, "gold"], [5.25, "pot"]]) {
    s.cylinder(x, 0.13, 0.895, 1.06, 0.075, 0.075, { c, spec: 0.1, rough: 0.2 });
    s.cylinder(x, 0.13, 1.06, 1.095, 0.08, 0.08, { c: "wood2" });
  }
  // Ladles and slices on a rail under the shelf.
  s.rod([3.35, 0.09, 0.8], [5.45, 0.09, 0.8], 0.008, 0.008, { c: "steel2" });
  for (let i = 0; i < 5; i++) {
    const x = 3.6 + i * 0.4;
    s.rod([x, 0.1, 0.8], [x, 0.1, 0.65], 0.007, 0.007, { c: "steel2" });
    if (i % 2) s.ellipsoid(x, 0.11, 0.63, 0.042, 0.02, 0.042, { c: "steel", spec: 0.3 });
    else s.box(x - 0.033, 0.09, 0.58, x + 0.033, 0.11, 0.67, { c: "steel", spec: 0.3 }, 0.006);
  }

  // The extractor hood: a lip with filters, a stepped canopy and a duct.
  s.box(6.05, 0, 0.99, 7.95, 0.5, 1.07, { c: "steel" }, 0.02);
  for (let i = 0; i < 5; i++) s.box(6.2 + i * 0.34, 0.49, 1.005, 6.45 + i * 0.34, 0.51, 1.05, { c: "steel2" }, 0.004);
  s.box(6.35, 0, 1.07, 7.65, 0.38, 1.19, { c: "steel" }, 0.03);
  s.box(6.75, 0, 1.19, 7.25, 0.26, COPING, { c: "steel2" }, 0.02);
}

/** Behind the dining table: a lantern, a harbour picture and a plant. */
function westWall(s) {
  s.box(0, 1.86, 1.12, 0.03, 1.94, 1.24, { c: "ink" }, 0.006);
  s.rod([0.02, 1.9, 1.18], [0.17, 1.9, 1.18], 0.012, 0.012, { c: "ink" });
  lantern(s, 0.17, 1.9, 1.01, 0.11, "lantern", 5);

  s.box(0, 2.6, 0.64, 0.05, 4.4, 1.18, { c: "wood" }, 0.012);
  s.box(0.03, 2.69, 0.72, 0.06, 4.31, 1.1, { c: "pic1" }, 0.003);
  s.ellipsoid(0.045, 3.15, 0.86, 0.045, 0.4, 0.15, { c: "pic3" });
  s.ellipsoid(0.045, 3.8, 0.86, 0.045, 0.42, 0.2, { c: "pic3" });
  s.box(0.03, 2.69, 0.72, 0.092, 4.31, 0.87, { c: "pic2" }, 0.003);
  s.box(0.06, 3.35, 0.79, 0.095, 3.75, 0.8, { c: "plate" }, 0.002);

  s.box(0, 5.7, 0.8, 0.24, 6.3, 0.835, { c: "wood" }, 0.01);
  vine(s, 0.13, 6, 0.835, "y");
}

/** The back counter from the sink to the stove, x 3 to 8. */
function counter(s) {
  const top = COUNTER;
  const under = top - 0.05;
  s.box(3.05, 0.1, 0, 8, 1.84, 0.07, { c: "ink" }, 0.01);
  s.box(3.03, 0.05, 0.05, 4, 1.89, under, { c: "steel" }, 0.015);
  s.box(4, 0.05, 0.05, 6, 1.89, under, { c: "cab" }, 0.01);
  s.box(6, 0.05, 0.05, 8, 1.89, under, { c: "steel" }, 0.015);
  s.box(3.01, 0.05, under, 6, 1.95, top, { c: "top" }, 0.012);
  s.box(6, 0.05, under, 8, 1.95, top, { c: "steel" }, 0.012);

  // Cupboard doors with brass pulls, steel ones under the sink, a tea towel.
  for (let i = 0; i < 4; i++) {
    const x = 4.05 + i * 0.49;
    s.box(x, 1.87, 0.1, x + 0.43, 1.915, 0.42, { c: "cab2" }, 0.01);
    s.box(x + (i % 2 ? 0.06 : 0.34), 1.91, 0.22, x + (i % 2 ? 0.09 : 0.37), 1.94, 0.33, { c: "gold" }, 0.006);
  }
  for (const x of [3.08, 3.54]) s.box(x, 1.87, 0.1, x + 0.41, 1.915, 0.42, { c: "steel2" }, 0.01);
  s.box(3.62, 1.91, 0.18, 3.86, 1.935, 0.43, { c: "plate", pat: 16 }, 0.005);
  s.box(3.62, 1.92, 0.23, 3.86, 1.94, 0.265, { c: "awning" }, 0.003);

  // Sink and tap.
  s.box(3.18, 0.55, top - 0.02, 3.86, 1.62, top + 0.012, { c: "steel" }, 0.02);
  s.box(3.25, 0.63, top - 0.02, 3.79, 1.54, top + 0.017, { c: "slate", spec: 0.12, rough: 0.2 }, 0.02);
  s.rod([3.52, 0.36, top], [3.52, 0.36, top + 0.26], 0.025, 0.025, { c: "steel2", spec: 0.4 });
  s.rod([3.52, 0.36, top + 0.255], [3.52, 0.75, top + 0.22], 0.022, 0.02, { c: "steel2", spec: 0.4 });

  // Greens on a board, a knife, mushrooms, bowls, bottles and a pot of chopsticks.
  s.box(4.15, 0.75, top, 4.95, 1.62, top + 0.05, { c: "wood" }, 0.015);
  for (let i = 0; i < 6; i++) {
    const [x, y] = [4.32 + (i % 3) * 0.16, 0.95 + (i > 2 ? 0.19 : 0)];
    s.ellipsoid(x, y, top + 0.09, 0.09, 0.075, 0.06, { c: i % 2 ? "leaf3" : "leaf2", pat: 10 });
  }
  s.box(4.78, 1, top + 0.05, 4.85, 1.32, top + 0.062, { c: "steel", spec: 0.4 }, 0.004);
  s.box(4.785, 1.32, top + 0.05, 4.845, 1.5, top + 0.075, { c: "ink" }, 0.008);
  dish(s, 4.3, 0.42, top, 0.16, 0.07, "steel");
  for (let i = 0; i < 5; i++) {
    const a = i * 1.26;
    s.ellipsoid(4.3 + Math.cos(a) * 0.07, 0.42 + Math.sin(a) * 0.07, top + 0.08, 0.05, 0.05, 0.04, { c: "mush" });
  }
  for (let i = 0; i < 5; i++) dish(s, 5.36, 0.85, top + i * 0.036, 0.17, 0.032);
  for (let i = 0; i < 5; i++) {
    const x = 5.08 + i * 0.14;
    s.cylinder(x, 0.35, top, top + 0.17, 0.036, 0.036, { c: ["hob", "awning", "leaf1", "gold", "hob"][i], spec: 0.12, rough: 0.15 });
    s.cylinder(x, 0.35, top + 0.17, top + 0.23, 0.016, 0.014, { c: "ink" });
  }
  s.cylinder(5.65, 1.45, top, top + 0.17, 0.075, 0.085, { c: "pot" });
  for (let i = 0; i < 5; i++) {
    const [dx, dy] = [Math.cos(i * 1.26) * 0.07, Math.sin(i * 1.26) * 0.07];
    s.rod([5.65, 1.45, top + 0.1], [5.65 + dx, 1.45 + dy, top + 0.33], 0.009, 0.009, { c: "wood" });
  }

  // The stove: four burners, a stockpot and a red casserole, two ovens.
  s.box(6.1, 0.2, top - 0.01, 7.9, 1.8, top + 0.015, { c: "hob", spec: 0.06, rough: 0.2 }, 0.01);
  for (const x of [6.5, 7.5]) {
    for (const y of [0.6, 1.35]) {
      s.cylinder(x, y, top + 0.01, top + 0.03, 0.2, 0.2, { c: "steel2" });
      s.cylinder(x, y, top + 0.02, top + 0.035, 0.13, 0.13, { c: "ink" });
    }
  }
  s.cylinder(6.5, 1.3, top + 0.035, top + 0.33, 0.27, 0.27, { c: "copper", spec: 0.35, rough: 0.25 });
  s.cylinder(6.5, 1.3, top + 0.33, top + 0.365, 0.285, 0.26, { c: "steel" });
  s.ellipsoid(6.5, 1.3, top + 0.39, 0.04, 0.04, 0.035, { c: "ink" });
  s.cylinder(6.5, 0.6, top + 0.035, top + 0.21, 0.23, 0.23, { c: "awning", spec: 0.15, rough: 0.2 });
  s.cylinder(6.5, 0.6, top + 0.21, top + 0.245, 0.24, 0.2, { c: "awning2" });
  s.ellipsoid(6.5, 0.6, top + 0.265, 0.035, 0.035, 0.03, { c: "gold" });
  for (const x of [6.08, 7.04]) {
    s.box(x + 0.05, 1.88, 0.08, x + 0.83, 1.925, 0.32, { c: "slate", spec: 0.1, rough: 0.2 }, 0.006);
    s.box(x + 0.1, 1.92, 0.335, x + 0.78, 1.945, 0.35, { c: "steel2" }, 0.005);
  }
  for (let x = 6.25; x < 7.9; x += 0.3) s.rod([x, 1.88, 0.4], [x, 1.93, 0.4], 0.028, 0.028, { c: "ink" });
}

/**
 * The fridge on x 8.05 to 8.95, its front at y 1.95 and 80 px tall, with the
 * low steel cupboard between it and the wall. `open` swings the upper doors
 * out and shows two shelves.
 */
function fridge(s, open) {
  const [west, east, back, front] = [8.05, 8.95, 0.7, 1.95];
  const body = front - 0.06;
  const steel = { c: "fridge", spec: 0.12, rough: 0.3 };
  const liner = { c: "liner" };
  const sill = 0.5;
  s.box(8.01, 0.05, 0.05, 8.96, back - 0.01, COUNTER, { c: "steel" }, 0.015);
  s.box(west + 0.02, back + 0.03, 0, east - 0.02, front - 0.03, 0.07, { c: "ink" }, 0.005);

  if (open) {
    // A shell around the lit space, then what stands in it.
    const wall = 0.05;
    const inside = 1.2;
    s.box(west, back, 0.04, east, body, sill - 0.03, steel, 0.02);
    s.box(west, back, sill - 0.03, east, inside, FRIDGE, steel, 0.02);
    s.box(west, inside - 0.02, sill - 0.03, west + wall, body, FRIDGE, steel, 0.01);
    s.box(east - wall, inside - 0.02, sill - 0.03, east, body, FRIDGE, steel, 0.01);
    s.box(west, inside - 0.02, FRIDGE - wall, east, body, FRIDGE, steel, 0.02);
    s.box(west + wall, inside, sill - 0.03, east - wall, inside + 0.02, FRIDGE - wall, liner, 0.003);
    s.box(west + wall, inside, sill - 0.03, west + wall + 0.015, body, FRIDGE - wall, liner, 0.003);
    s.box(east - wall - 0.015, inside, sill - 0.03, east - wall, body, FRIDGE - wall, liner, 0.003);
    s.box(west + wall, inside, sill - 0.03, east - wall, body, sill, liner, 0.003);
    const upper = 0.9;
    s.box(west + wall, inside, upper - 0.02, east - wall, body - 0.02, upper, { c: "liner", spec: 0.1 }, 0.004);
    // The lamp along the top of the back wall.
    s.box(8.2, inside + 0.02, 1.2, 8.8, inside + 0.05, 1.27, { c: "lamp" }, 0.01);
    for (const z of [sill, upper]) tub(s, 8.13, 1.52, z);
  } else {
    s.box(west, back, 0.04, east, body, FRIDGE, steel, 0.03);
  }

  // The drawer below and the two doors above.
  s.box(west, body, 0.07, east, front, sill - 0.04, steel, 0.015);
  s.box(8.3, front - 0.005, 0.38, 8.7, front + 0.03, 0.405, { c: "steel2" }, 0.008);
  for (const side of [-1, 1]) fridgeDoor(s, side, open ? DOOR_SWING : 0, sill - 0.025, FRIDGE);
}

/** An upper door hinged at the fridge's west (-1) or east (1) front corner. */
function fridgeDoor(s, side, swing, bottom, top) {
  // Open, it stands back against the body it hangs on.
  const hinge = [side < 0 ? 8.05 : 8.95, swing ? 1.9 : 1.95];
  // Along the door from its hinge, and out of its painted face.
  const along = [-side * Math.cos(swing), Math.sin(swing)];
  const out = [side * Math.sin(swing), Math.cos(swing)];
  const turn = turnZ(-side * swing);
  const slab = ([u0, u1], [v0, v1], [z0, z1], material, round) => {
    const [u, v] = [(u0 + u1) / 2, (v0 + v1) / 2];
    const x = hinge[0] + along[0] * u + out[0] * v;
    const y = hinge[1] + along[1] * u + out[1] * v;
    const [a, b] = [(u1 - u0) / 2, (v1 - v0) / 2];
    s.box(x - a, y - b, z0, x + a, y + b, z1, material, round, turn);
  };
  slab([0, 0.44], [-0.055, 0], [bottom, top], { c: "fridge", spec: 0.12, rough: 0.3 }, 0.015);
  slab([0.375, 0.41], [-0.005, 0.035], [0.72, 1.12], { c: "steel2", spec: 0.2 }, 0.01);
  if (side > 0) slab([0.09, 0.21], [-0.002, 0.004], [0.98, 1.11], { c: "awning2" }, 0.002);
  else slab([0.1, 0.22], [-0.002, 0.004], [1.02, 1.16], { c: "gold2" }, 0.002);
  if (!swing) return;
  // The white inside of the door and its two racks of bottles.
  slab([0.02, 0.42], [-0.065, -0.05], [bottom + 0.02, top - 0.03], { c: "liner" }, 0.004);
  for (const z of [0.58, 0.95]) {
    slab([0.06, 0.38], [-0.13, -0.06], [z, z + 0.08], { c: "plate" }, 0.008);
    for (let i = 0; i < 3; i++) {
      const [u, v] = [0.12 + i * 0.1, -0.095];
      const [x, y] = [hinge[0] + along[0] * u + out[0] * v, hinge[1] + along[1] * u + out[1] * v];
      s.cylinder(x, y, z + 0.02, z + 0.17, 0.028, 0.026, { c: ["leaf1", "gold", "awning"][i], spec: 0.1 });
    }
  }
}

/** A shallow tub heaped with mushrooms, its west back corner at (x,y,z). */
function tub(s, x, y, z) {
  s.box(x, y, z, x + 0.46, y + 0.3, z + 0.1, { c: "steel2" }, 0.02);
  s.box(x + 0.02, y + 0.02, z + 0.05, x + 0.44, y + 0.28, z + 0.105, { c: "wood2" }, 0.01);
  for (let i = 0; i < 15; i++) {
    const at = [x + 0.07 + (i % 5) * 0.08, y + 0.07 + Math.floor(i / 5) * 0.08];
    const lift = 0.125 + rnd(i, 4) * 0.025;
    s.ellipsoid(at[0], at[1], z + lift, 0.046, 0.046, 0.034, { c: "mush" });
  }
}

/** The round hotpot table with four stools, all on x 1 to 3, y 2 to 4. */
function table(s) {
  const [x, y] = [2, 3];
  s.cylinder(x, y, 0, 0.05, 0.27, 0.24, { c: "wood2" });
  s.cylinder(x, y, 0.04, TABLE - 0.05, 0.075, 0.075, { c: "wood2" });
  s.cylinder(x, y, TABLE - 0.06, TABLE, 0.64, 0.66, { c: "table", spec: 0.05, rough: 0.3 });
  // A split pot: red broth with clear stock beside it.
  s.cylinder(x, y, TABLE, TABLE + 0.03, 0.27, 0.27, { c: "hob" });
  s.cylinder(x, y, TABLE + 0.03, TABLE + 0.15, 0.2, 0.235, { c: "copper", spec: 0.35, rough: 0.25 });
  s.cylinder(x, y, TABLE + 0.13, TABLE + 0.155, 0.21, 0.21, { c: "broth", spec: 0.1, rough: 0.1 });
  s.ellipsoid(x - 0.09, y + 0.02, TABLE + 0.155, 0.1, 0.15, 0.008, { c: "broth2" }, turnZ(0.3));
  for (let i = 0; i < 6; i++) {
    const [px, py] = [x + Math.cos(i * 1.9) * 0.13, y + Math.sin(i * 1.9) * 0.13];
    s.ellipsoid(px, py, TABLE + 0.162, 0.036, 0.036, 0.02, { c: ["leaf3", "meat", "mush"][i % 3] });
  }
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    const [cos, sin] = [Math.cos(a), Math.sin(a)];
    dish(s, x + cos * 0.46, y + sin * 0.46, TABLE, 0.09, 0.055);
    // Chopsticks beside the bowl.
    for (const across of [0.125, 0.15]) {
      const at = (r) => [x + cos * r - sin * across, y + sin * r + cos * across, TABLE + 0.008];
      s.rod(at(0.36), at(0.57), 0.006, 0.006, { c: "wood2" });
    }
    // A plate to share between each pair of seats.
    const b = a + Math.PI / 4 + 0.12;
    const [px, py] = [x + Math.cos(b) * 0.46, y + Math.sin(b) * 0.46];
    s.cylinder(px, py, TABLE, TABLE + 0.022, 0.09, 0.11, { c: "plate" });
    for (let k = 0; k < 3; k++) {
      s.ellipsoid(px + (k - 1) * 0.05, py, TABLE + 0.036, 0.042, 0.06, 0.018, { c: i % 2 ? "meat" : "leaf3" });
    }
    // The west stool is its own piece, so a guest can sit between it and the table.
    if (i !== 2) stool(s, i);
  }
}

/** The stool on the table's east, south, west or north side: 0 to 3. */
function stool(s, side) {
  const a = (side * Math.PI) / 2;
  const [sx, sy] = [2 + Math.cos(a) * 0.79, 3 + Math.sin(a) * 0.79];
  s.cylinder(sx, sy, 0.27, STOOL_TOP, 0.175, 0.18, { c: "awning", spec: 0.05 });
  for (let k = 0; k < 4; k++) {
    const [lx, ly] = [Math.cos(k * 1.571 + 0.785), Math.sin(k * 1.571 + 0.785)];
    s.rod([sx + lx * 0.1, sy + ly * 0.1, 0.27], [sx + lx * 0.15, sy + ly * 0.15, 0], 0.02, 0.018, { c: "wood2" });
  }
}

/** The steel prep island on x 4 to 6, y 3 to 5: greens, meat and pots below. */
function island(s) {
  const top = ISLAND;
  for (const x of [4.12, 5.88]) {
    for (const y of [3.24, 4.76]) s.box(x - 0.035, y - 0.035, 0, x + 0.035, y + 0.035, top - 0.03, { c: "steel2" }, 0.01);
  }
  s.box(4.08, 3.2, 0.11, 5.92, 4.8, 0.145, { c: "steel" }, 0.01);
  s.box(4.05, 3.15, top - 0.06, 5.95, 4.85, top, { c: "steel" }, 0.015);

  s.box(4.25, 3.4, top, 4.95, 4.5, top + 0.065, { c: "steel2" }, 0.015);
  s.box(4.29, 3.44, top + 0.03, 4.91, 4.46, top + 0.07, { c: "leafd" }, 0.01);
  for (let i = 0; i < 12; i++) {
    const [x, y] = [4.41 + (i % 3) * 0.19, 3.58 + Math.floor(i / 3) * 0.245];
    s.ellipsoid(x, y, top + 0.085, 0.1, 0.12, 0.06, { c: i % 2 ? "leaf3" : "leaf2", pat: 10 });
  }
  s.box(5.13, 3.35, top, 5.76, 4.15, top + 0.04, { c: "plate" }, 0.02);
  for (let i = 0; i < 8; i++) {
    const [x, y] = [5.3 + (i % 2) * 0.29, 3.47 + Math.floor(i / 2) * 0.185];
    s.ellipsoid(x, y, top + 0.05, 0.13, 0.072, 0.028, { c: i % 3 === 1 ? "meat2" : "meat" }, turnZ(0.4));
  }
  dish(s, 5.45, 4.48, top, 0.18, 0.12);
  for (let i = 0; i < 6; i++) {
    const r = i ? 0.09 : 0;
    s.ellipsoid(5.45 + Math.cos(i * 1.26) * r, 4.48 + Math.sin(i * 1.26) * r, top + 0.125, 0.056, 0.056, 0.042, { c: "mush" });
  }

  for (const x of [4.42, 4.86]) {
    s.cylinder(x, 4.52, 0.145, 0.33, 0.17, 0.17, { c: "copper", spec: 0.2, rough: 0.3 });
    s.cylinder(x, 4.52, 0.33, 0.345, 0.175, 0.16, { c: "steel" });
  }
  s.box(5.25, 4.2, 0.145, 5.78, 4.7, 0.33, { c: "wood", c2: "wood2", pat: 6 }, 0.015);
}

/** The teal way out, seen from inside, in the frame the game outlines. */
function exit(s) {
  const front = 7.96;
  s.box(2.25, front - 0.06, 0, 2.95, front, EXIT, { c: "stone" }, 0.01);
  s.box(2.32, front - 0.05, 0.01, 2.88, front + 0.012, EXIT - 0.07, { c: "door" }, 0.01);
  s.box(2.4, front, 0.58, 2.8, front + 0.02, EXIT - 0.15, { c: "window", em: WINDOW_EMISSION }, 0.004);
  s.box(2.585, front, 0.56, 2.615, front + 0.028, EXIT - 0.13, { c: "door" }, 0.004);
  s.box(2.38, front, 0.81, 2.82, front + 0.028, 0.84, { c: "door" }, 0.004);
  s.box(2.4, front, 0.12, 2.8, front + 0.02, 0.47, { c: "door2" }, 0.01);
  s.ellipsoid(2.83, front + 0.012, 0.52, 0.025, 0.025, 0.025, { c: "gold", spec: 0.4 });
}

/**
 * The writing desk on cell (0,5), its back to the west wall: an order pad on a
 * blotter and a telephone. The desktop is 36 px up, under the wall's plant.
 */
function desk(s) {
  const top = 0.612;
  const under = top - 0.045;
  const frame = { c: "wood2" };
  for (const x of [0.12, 0.66]) {
    for (const y of [5.11, 5.89]) s.box(x - 0.03, y - 0.03, 0, x + 0.03, y + 0.03, under, frame, 0.012);
  }
  s.box(0.08, 5.06, under, 0.71, 5.94, top, { c: "cab2", spec: 0.05, rough: 0.3 }, 0.014);
  // A drawer to each side of its front, and a rail at each end.
  s.box(0.13, 5.11, under - 0.13, 0.67, 5.89, under, frame, 0.008);
  for (const y of [5.16, 5.53]) {
    s.box(0.66, y, under - 0.115, 0.69, y + 0.31, under - 0.015, { c: "cab" }, 0.008);
    s.box(0.68, y + 0.125, under - 0.08, 0.705, y + 0.185, under - 0.05, { c: "gold", spec: 0.3 }, 0.006);
  }

  // The blotter, the pad with its red binding, and a pencil beside it.
  s.box(0.25, 5.46, top, 0.66, 5.91, top + 0.008, { c: "trim" }, 0.004);
  s.box(0.33, 5.54, top + 0.008, 0.58, 5.86, top + 0.024, { c: "plate" }, 0.004);
  s.box(0.33, 5.54, top + 0.02, 0.58, 5.585, top + 0.03, { c: "awning" }, 0.003);
  s.rod([0.62, 5.57, top + 0.018], [0.615, 5.8, top + 0.018], 0.01, 0.01, { c: "gold" });
  s.rod([0.615, 5.8, top + 0.018], [0.614, 5.835, top + 0.018], 0.01, 0.001, { c: "ink" });

  // The telephone: a sloped base, a white dial and the handset resting across it.
  const red = { c: "awning", spec: 0.15, rough: 0.2 };
  s.box(0.2, 5.13, top, 0.46, 5.41, top + 0.06, red, 0.025);
  s.box(0.22, 5.15, top + 0.05, 0.37, 5.39, top + 0.09, red, 0.02);
  s.cylinder(0.4, 5.27, top + 0.055, top + 0.068, 0.055, 0.05, { c: "plate" });
  s.cylinder(0.4, 5.27, top + 0.06, top + 0.072, 0.02, 0.018, { c: "gold", spec: 0.3 });
  s.rod([0.28, 5.15, top + 0.118], [0.28, 5.39, top + 0.118], 0.022, 0.022, red);
  for (const y of [5.155, 5.385]) s.ellipsoid(0.28, y, top + 0.105, 0.048, 0.042, 0.036, red);
}

/** The pallet on cell (4,7) where deliveries land, 10 px high. */
function pallet(s) {
  // Three bearers under five boards.
  for (const x of [4.08, 4.465, 4.85]) s.box(x, 7.09, 0, x + 0.07, 7.91, 0.115, { c: "pallet2" }, 0.008);
  for (let i = 0; i < 5; i++) {
    const y = 7.08 + i * 0.173;
    s.box(4.08, y, 0.11, 4.92, y + 0.148, 0.17, { c: "pallet", c2: "pallet2", pat: 0 }, 0.008);
  }
}

/** A taped carton from (x0,y0) to (x1,y1), standing on `z0` and `tall` units high. */
function carton(s, x0, y0, x1, y1, z0, tall) {
  const z1 = z0 + tall;
  s.box(x0, y0, z0, x1, y1, z1, { c: "card" }, 0.012);
  // The seam between the flaps, the tape over it and its ends down two sides.
  const [mid, half] = [(y0 + y1) / 2, 0.035];
  s.box(x0 + 0.004, mid - 0.004, z1 - 0.008, x1 - 0.004, mid + 0.004, z1 + 0.002, { c: "card2" }, 0.001);
  s.box(x0 - 0.002, mid - half, z1 - 0.006, x1 + 0.002, mid + half, z1 + 0.004, { c: "tape", spec: 0.1 }, 0.001);
  s.box(x1 - 0.006, mid - half, z1 - 0.09, x1 + 0.003, mid + half, z1, { c: "tape", spec: 0.1 }, 0.001);
}

/** The delivery: four cartons and one on top, within the pallet and 50 px high. */
function cartons(s) {
  const deck = 0.17;
  carton(s, 4.13, 7.13, 4.52, 7.53, deck, 0.34);
  carton(s, 4.55, 7.12, 4.87, 7.47, deck, 0.27);
  carton(s, 4.14, 7.57, 4.45, 7.86, deck, 0.23);
  carton(s, 4.47, 7.5, 4.88, 7.87, deck, 0.36);
  carton(s, 4.5, 7.53, 4.82, 7.83, deck + 0.364, 0.29);
}

/** The pedal bin on cell (9,4), 45 px high with its teal lid. */
function bin(s) {
  const steel = { c: "steel", spec: 0.25, rough: 0.25 };
  s.box(9.26, 4.28, 0, 9.74, 4.72, 0.07, { c: "ink" }, 0.02);
  s.box(9.25, 4.27, 0.06, 9.75, 4.73, 0.65, steel, 0.06);
  s.box(9.23, 4.25, 0.64, 9.77, 4.75, 0.71, { c: "trim", spec: 0.1, rough: 0.25 }, 0.025);
  s.box(9.29, 4.31, 0.7, 9.71, 4.69, 0.755, { c: "door", spec: 0.1, rough: 0.25 }, 0.04);
  // The pedal, and the rod's dark slot above it.
  s.box(9.4, 4.72, 0.005, 9.6, 4.8, 0.04, { c: "steel2", spec: 0.3 }, 0.008);
  s.box(9.485, 4.725, 0.07, 9.515, 4.735, 0.2, { c: "ink" }, 0.002);
}

/**
 * The room as it is when `sprite` is rendered. `pieces` maps each sprite in it
 * to its range of primitives. A thing that changes is one of several pieces, so
 * that no picture is lit with another's parts in the way. What only comes and
 * goes, like the boxes and a guest, is modelled for its own sprite alone and
 * never shades the room.
 */
export function shopModel(sprite = "shop-room") {
  const s = new Scene(PALETTE, STYLE);
  const pieces = {};
  const piece = (name, build) => {
    const start = s.primitives.length;
    build();
    pieces[name] = [start, s.primitives.length];
  };
  piece("shop-room", () => room(s));
  piece("shop-counter", () => counter(s));
  const open = sprite === "fridge-open";
  piece(open ? "fridge-open" : "fridge", () => fridge(s, open));
  piece("shop-stool", () => stool(s, 2));
  piece("shop-table", () => table(s));
  piece("shop-island", () => island(s));
  piece("shop-exit", () => exit(s));
  piece("shop-desk", () => desk(s));
  const boxes = sprite === "shop-boxes";
  piece(boxes ? "shop-boxes" : "shop-pallet", () => {
    pallet(s);
    if (boxes) cartons(s);
  });
  piece("shop-bin", () => bin(s));
  const seated = /^guest-(\d)-seated$/.exec(sprite);
  if (seated) {
    const { x, y } = SEAT;
    piece(sprite, () => addGuest(s, Number(seated[1]), { seated: true, x, y }));
  }
  return { scene: s, pieces };
}
