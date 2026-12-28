import type { Container } from "pixi.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AT, STRIDE, TYPE } from "../../../tools/art/scene.js";
import { shopModel } from "../../../tools/art/shop.js";
import {
  serviceSpots,
  shop,
  shopCounter,
  shopIsland,
  shopSpots,
  shopTable,
  street,
  type Footprint,
} from "../content/scenes";
import { cellCenter, toCell } from "../world/grid";
import { isWalkable } from "../world/path";
import type { Cell, Point } from "../types";
import { ACTOR_BODY, drawActor, placeActor } from "./actor";
import { loadFakeArt } from "./art.fake";
import { raised } from "./ink";
import { hitShape, PIECES, type Bulk, type CratePiece, type FridgePiece, type Piece } from "./kitchen";
import { project, unproject } from "./projection";
import {
  drawShop,
  setCrateFull,
  setFridgeOpen,
  setSignOpen,
  setStove,
  setTable,
  setTrays,
  tickShop,
  type StoveState,
  type TableState,
} from "./shop";

// The room and the shopkeeper are sprites.
loadFakeArt();

const art = drawShop(shop);
const layer = (label: string) => art.getChildByLabel(label) as Container;
const props = layer("props").children as Piece[];

const fridge = layer("props").getChildByLabel("fridge") as FridgePiece;
const crate = layer("props").getChildByLabel("crate") as CratePiece;

const blocked = new Set(shop.blocked.map(({ x, y }) => `${x},${y}`));
const walkable: Cell[] = [];
for (let x = 0; x < shop.size.width; x++) {
  for (let y = 0; y < shop.size.height; y++) {
    if (isWalkable(shop, { x, y })) walkable.push({ x, y });
  }
}

const oneCell = ({ x, y }: Cell): Footprint => ({ x0: x, x1: x, y0: y, y1: y });
type State = Readonly<{
  open: boolean;
  full: boolean;
  table: TableState;
  trays: boolean;
  stove: StoveState;
  sign: boolean;
}>;

/** As the room is first drawn. */
const QUIET: State = {
  open: false,
  full: false,
  table: "bare",
  trays: false,
  stove: { broth: false, pots: 0 },
  sign: false,
};
const BUSY: State = {
  open: false,
  full: false,
  table: "laid",
  trays: true,
  stove: { broth: true, pots: 2 },
  sign: true,
};
/** Between them these show every picture of every changing piece. */
const STATES: readonly (readonly [string, State])[] = [
  ["quiet", QUIET],
  ["boxes", { ...QUIET, full: true }],
  ["fridge open", { ...QUIET, open: true }],
  ["fridge open, boxes", { ...QUIET, open: true, full: true }],
  ["busy", BUSY],
  ["busy, fridge open, boxes", { ...BUSY, open: true, full: true }],
  ["dirty table, one pot", { ...QUIET, table: "dirty", stove: { broth: false, pots: 1 } }],
];
function show({ open, full, table, trays, stove, sign }: State, room = art): void {
  setFridgeOpen(room, open);
  setCrateFull(room, full);
  setTable(room, table);
  setTrays(room, trays);
  setStove(room, stove);
  setSignOpen(room, sign);
}

/** The ground a prop belongs to: a furniture footprint, the door's cell or a spot's. */
function footprintOf(prop: Container): Footprint {
  const { x, y } = toCell(unproject(prop.position));
  const exit = { x0: 2, x1: 2, y0: 7, y1: 7 };
  const spots = [...Object.values(shopSpots), serviceSpots.sign].map(({ cell }) => oneCell(cell));
  return [shopTable, shopIsland, shopCounter, exit, ...spots].find(
    (area) => x >= area.x0 && x <= area.x1 && y >= area.y0 && y <= area.y1,
  )!;
}

/** Props drawn after a shopkeeper on `cell` that paint over one of `points`. */
function covering(cell: Cell, points: readonly Point[]): string[] {
  const actor = drawActor();
  placeActor(actor, cellCenter(cell));
  return props
    .filter(
      (prop) =>
        prop.zIndex >= actor.zIndex &&
        points.some((point) =>
          prop.containsPoint({ x: actor.x + point.x, y: actor.y + point.y }),
        ),
    )
    .map((prop) => prop.label);
}

afterEach(() => show(QUIET));

describe("drawShop", () => {
  it("keeps flat terrain apart from sortable props", () => {
    expect(art.label).toBe("shop");
    expect(art.children.map((child) => child.label)).toEqual(["terrain", "props"]);
    expect(layer("props").sortableChildren).toBe(true);
  });

  it("gives every prop its own label", () => {
    const labels = props.map((prop) => prop.label).sort();
    expect(labels).toEqual(
      ["bin", "counter", "crate", "desk", "exit", "fridge", "island", "sign", "stool", "table"],
    );
  });

  it("orders props by projected foot y, then by id", () => {
    const order = props.map((prop) => [prop.zIndex, prop.label] as const);
    const expected = [...order].sort(
      ([ay, a], [by, b]) => ay - by || a.localeCompare(b),
    );
    expect(order).toEqual(expected);
  });

  it("stands every raised prop on a blocked cell", () => {
    for (const prop of props) {
      const { x, y } = toCell(unproject(prop.position));
      expect([prop.label, blocked.has(`${x},${y}`)]).toEqual([prop.label, true]);
      expect(prop.zIndex).toBe(prop.position.y);
      // The pivot cancels the position, so the art is where it was drawn.
      expect([prop.pivot.x, prop.pivot.y]).toEqual([prop.position.x, prop.position.y]);
    }
  });

  it.each(STATES)("never covers the shopkeeper's chest or head on an open cell: %s", (_, state) => {
    show(state);
    const upper = ACTOR_BODY.filter((point) => point.y <= -39);
    expect(upper.length).toBeGreaterThan(0);
    const hidden = walkable.flatMap((cell) =>
      covering(cell, upper).map((label) => `${label} at ${cell.x},${cell.y}`),
    );
    expect(walkable).toHaveLength(53);
    expect(hidden).toEqual([]);
    // Guard against a vacuous pass: some furniture does stand over some legs.
    expect(walkable.some((cell) => covering(cell, ACTOR_BODY).length)).toBe(true);
  });

  it.each(STATES)("draws every prop on the correct side of a figure beside it: %s", (_, state) => {
    show(state);
    const body = [-14, 0, 14].flatMap((x) => [2, 20, 40, 58].map((up) => ({ x, y: -up })));
    const wrong: string[] = [];
    for (const cell of walkable) {
      const feet = project(cellCenter(cell));
      for (const prop of props) {
        const over = body.some((point) =>
          prop.containsPoint({ x: feet.x + point.x, y: feet.y + point.y }),
        );
        if (!over) continue;
        // East or south of a footprint is nearer the camera than it.
        const area = footprintOf(prop);
        const behindActor = cell.x > area.x1 || cell.y > area.y1;
        const ok = behindActor ? prop.zIndex < feet.y : prop.zIndex > feet.y;
        if (!ok) wrong.push(`${prop.label} vs cell ${cell.x},${cell.y}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  // Cell centres miss the positions in between, so walk every step past the new pieces.
  it.each(STATES)("keeps a walking figure whole and on the correct side of the small pieces: %s", (_, state) => {
    show(state);
    const added = props.filter(({ label }) => ["desk", "crate", "bin", "sign", "stool"].includes(label));
    const wrong: string[] = [];
    let overlaps = 0;
    for (const from of walkable) {
      for (const to of [{ x: from.x + 1, y: from.y }, { x: from.x, y: from.y + 1 }]) {
        if (!isWalkable(shop, to)) continue;
        for (let i = 1; i < 12; i++) {
          const at = {
            x: from.x + 0.5 + ((to.x - from.x) * i) / 12,
            y: from.y + 0.5 + ((to.y - from.y) * i) / 12,
          };
          const feet = project(at);
          const over = (prop: Piece, { x, y }: Point) =>
            prop.containsPoint({ x: feet.x + x, y: feet.y + y });
          for (const prop of added) {
            const body = [-14, 0, 14].flatMap((x) => [2, 20, 40, 58].map((up) => ({ x, y: -up })));
            if (!body.some((point) => over(prop, point))) continue;
            overlaps++;
            const area = footprintOf(prop);
            const inFront = at.x >= area.x1 + 1 || at.y >= area.y1 + 1;
            const sorted = inFront ? prop.zIndex < feet.y : prop.zIndex > feet.y;
            if (!sorted) wrong.push(`${prop.label} at ${at.x},${at.y} sorts wrong`);
            const upper = ACTOR_BODY.filter((point) => point.y <= -39);
            if (!inFront && upper.some((point) => over(prop, point))) {
              wrong.push(`${prop.label} covers the chest at ${at.x},${at.y}`);
            }
          }
        }
      }
    }
    expect(overlaps).toBeGreaterThan(0);
    expect(wrong).toEqual([]);
  });

  it.each(["exit", "fridge"] as const)("throws without the %s site", (id) => {
    const without = { ...shop, sites: shop.sites.filter((site) => site.id !== id) };
    expect(() => drawShop(without)).toThrow(id);
  });

  it("throws for a scene it has no pictures of", () => {
    expect(() => drawShop(street)).toThrow("No shop art");
  });
});

describe("setFridgeOpen", () => {
  const showing = () =>
    fridge.children.filter((picture) => picture.visible).map((picture) => picture.label);

  it("starts shut", () => {
    const fresh = drawShop(shop).getChildByLabel("props")!.getChildByLabel("fridge")!;
    expect(fresh.children.map(({ label, visible }) => [label, visible])).toEqual([
      ["fridge", true],
      ["fridge-open", false],
    ]);
  });

  it("shows exactly one picture, both ways and when repeated", () => {
    for (const open of [true, true, false, false, true, false]) {
      setFridgeOpen(art, open);
      expect(showing()).toEqual([open ? "fridge-open" : "fridge"]);
    }
  });

  it("takes hits on the doors only while they are out", () => {
    const door = raised(8, 2.3, 60);
    expect(fridge.containsPoint(door)).toBe(false);
    setFridgeOpen(art, true);
    expect(fridge.containsPoint(door)).toBe(true);
  });
});

describe("setCrateFull", () => {
  const showing = () =>
    crate.children.filter((picture) => picture.visible).map((picture) => picture.label);

  it("starts bare", () => {
    const fresh = drawShop(shop).getChildByLabel("props")!.getChildByLabel("crate")!;
    expect(fresh.children.map(({ label, visible }) => [label, visible])).toEqual([
      ["shop-pallet", true],
      ["shop-boxes", false],
    ]);
  });

  it("shows exactly one picture, both ways and when repeated", () => {
    for (const full of [true, true, false, false, true, false, true, false]) {
      setCrateFull(art, full);
      expect(showing()).toEqual([full ? "shop-boxes" : "shop-pallet"]);
    }
  });

  it("covers the boxes only while they are there, and the pallet always", () => {
    const box = raised(4.66, 7.68, 46);
    const deck = raised(4.9, 7.5, 10);
    expect([crate.containsPoint(box), crate.containsPoint(deck)]).toEqual([false, true]);
    setCrateFull(art, true);
    expect([crate.containsPoint(box), crate.containsPoint(deck)]).toEqual([true, true]);
  });
});

/** A prop of a freshly drawn room, and which of its pictures show. */
const picturesOf = (room: Container, id: string) =>
  (room.getChildByLabel("props")!.getChildByLabel(id)!.children as Container[])
    .filter((picture) => picture.visible)
    .map((picture) => picture.label);

describe("drawShop's quiet room", () => {
  it.each([
    ["table", ["shop-table"]],
    ["island", ["shop-island"]],
    ["sign", ["shop-sign-closed"]],
    ["counter", ["shop-counter", "stockpot"]],
    ["stool", ["base", "sun"]],
  ])("shows the %s as it starts", (id, shown) => {
    expect(picturesOf(drawShop(shop), id)).toEqual(shown);
  });
});

describe("setTable", () => {
  const PICTURES = { bare: "shop-table", laid: "shop-table-laid", dirty: "shop-table-dirty" } as const;

  it("shows exactly the picture asked for, however often and in any order", () => {
    for (const state of ["laid", "laid", "dirty", "bare", "bare", "dirty", "laid", "bare"] as const) {
      setTable(art, state);
      expect(picturesOf(art, "table")).toEqual([PICTURES[state]]);
    }
  });
});

describe("setTrays", () => {
  it("shows exactly one picture of the island, both ways and when repeated", () => {
    for (const any of [true, true, false, false, true, false]) {
      setTrays(art, any);
      expect(picturesOf(art, "island")).toEqual([any ? "shop-island-trays" : "shop-island"]);
    }
  });

  it("takes a tap on the island either way", () => {
    const island = layer("props").getChildByLabel("island") as Piece;
    for (const any of [false, true]) {
      setTrays(art, any);
      expect(island.containsPoint(raised(5, 4, 28))).toBe(true);
    }
  });
});

describe("setSignOpen", () => {
  it("shows exactly one face of the sign, both ways and when repeated", () => {
    for (const open of [true, true, false, false, true, false]) {
      setSignOpen(art, open);
      expect(picturesOf(art, "sign")).toEqual([open ? "shop-sign-open" : "shop-sign-closed"]);
    }
  });
});

describe("setStove", () => {
  const STOVES: StoveState[] = [false, true].flatMap((broth) =>
    ([0, 1, 2] as const).map((pots) => ({ broth, pots })),
  );
  const expected = ({ broth, pots }: StoveState) => [
    "shop-counter",
    ...(pots >= 2 ? ["shop-pot-back", "back-steam"] : []),
    broth ? "shop-broth" : "",
    ...(broth ? ["broth-steam"] : []),
    ...(pots >= 1 ? ["shop-pot-front", "front-steam"] : []),
  ];
  /** Every picture on the stove that shows, the stockpot by the one of its two. */
  const showing = () =>
    (layer("props").getChildByLabel("counter")!.children as Container[]).flatMap((part) => {
      if (!part.visible) return [];
      if (part.label.startsWith("shop-") || part.label.endsWith("-steam")) return [part.label];
      return (part.children as Container[]).filter((c) => c.visible).map((c) => c.label);
    });

  it("shows each thing once, through every change from any state to any other", () => {
    for (const before of STOVES) {
      for (const after of STOVES) {
        setStove(art, before);
        setStove(art, after);
        setStove(art, after);
        const want = expected(after).map((label) => label || "shop-stockpot");
        expect(showing()).toEqual(want);
      }
    }
  });

  it("draws the broth and both pots at once, all behind whoever stands at the stove", () => {
    setStove(art, { broth: true, pots: 2 });
    expect(showing()).toEqual(expect.arrayContaining(["shop-broth", "shop-pot-front", "shop-pot-back"]));
    const counter = layer("props").getChildByLabel("counter")!;
    const pots = [raised(6.5, 1.3, 45), raised(7.1, 1.35, 38), raised(6.5, 0.55, 38)];
    for (const pot of pots) expect((counter as Piece).containsPoint(pot)).toBe(true);
    for (const cell of walkable.filter(({ x, y }) => y === 2 && x >= 3)) {
      expect(counter.zIndex).toBeLessThan(project(cellCenter(cell)).y);
    }
  });
});

describe("tickShop", () => {
  const busy = () => {
    const room = drawShop(shop);
    setStove(room, { broth: true, pots: 2 });
    return room;
  };
  /** Where every puff of steam is, and how faint. */
  const puffs = (room: Container) =>
    (room.getChildByLabel("props")!.getChildByLabel("counter")!.children as Container[])
      .filter(({ label }) => label.endsWith("-steam"))
      .flatMap((steam) => steam.children.map((p) => [p.x, p.y, p.alpha, p.scale.x]));
  const motion = (reduced: boolean) =>
    vi.stubGlobal("window", {
      matchMedia: (query: string) => ({
        matches: reduced && query === "(prefers-reduced-motion: reduce)",
      }),
    });

  afterEach(() => vi.unstubAllGlobals());

  it("moves the steam on", () => {
    motion(false);
    const room = busy();
    const before = puffs(room);
    expect(before).toHaveLength(15);
    tickShop(room, 0.3);
    const after = puffs(room);
    after.forEach((puff, i) => expect(puff).not.toEqual(before[i]));
  });

  it("stands still with reduced motion, with the steam still to be seen", () => {
    motion(true);
    const room = busy();
    const before = puffs(room);
    tickShop(room, 0.3);
    tickShop(room, 1.1);
    expect(puffs(room)).toEqual(before);
    expect(before.filter(([, , alpha]) => alpha > 0.5).length).toBeGreaterThan(3);
  });

  it("keeps the steam rising from its pot, however long it runs", () => {
    motion(false);
    const room = busy();
    const start = puffs(room).map(([, y]) => y);
    for (let i = 0; i < 2000; i++) tickShop(room, 0.1);
    puffs(room).forEach(([, y], i) => expect(Math.abs(y - start[i])).toBeLessThanOrEqual(28));
  });
});

describe("the sign", () => {
  it("never hides the head of a shopkeeper behind it", () => {
    const board = layer("props").getChildByLabel("sign") as Piece;
    const feet = project(cellCenter(serviceSpots.sign.cell));
    const head = ACTOR_BODY.filter((point) => point.y <= -39);
    let covered = 0;
    // Every place on the floor behind it, as close as half a px.
    for (let x = feet.x - 24; x <= feet.x + 24; x++) {
      for (let y = feet.y - 60; y < feet.y; y += 0.5) {
        for (const point of head) {
          const { x: tx, y: ty } = unproject({ x, y });
          if (!isWalkable(shop, { x: Math.floor(tx), y: Math.floor(ty) })) continue;
          if (board.containsPoint({ x: x + point.x, y: y + point.y })) covered++;
        }
      }
    }
    expect(covered).toBe(0);
  });
});

type Extent = { low: number[]; high: number[] };

/** The world box around one of the art tool's primitives. */
function extentOf(primitive: number[]): Extent {
  const [x, y, z, w] = primitive.slice(4, 8);
  const [a, b, c, radius] = primitive.slice(8, 12);
  // The turned axes, one row per world axis.
  const rows = [
    [1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y)],
    [2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)],
    [2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)],
  ];
  const reach = rows.map(([i, j, k]) => {
    if (primitive[AT.type] === TYPE.box) return Math.abs(i) * a + Math.abs(j) * b + Math.abs(k) * c + radius;
    if (primitive[AT.type] === TYPE.cylinder) return Math.max(a, b) * Math.hypot(i, j) + Math.abs(k) * c;
    return Math.hypot(i * a, j * b, k * c);
  });
  return {
    low: reach.map((r, i) => primitive[i] - r),
    high: reach.map((r, i) => primitive[i] + r),
  };
}

/** The world box around one piece of the room as the art tool models it. */
function modelledParts(name: string): Extent[] {
  const { scene, pieces } = shopModel(name);
  const [start, end] = (pieces as Record<string, number[]>)[name];
  const parts = (scene.primitives as unknown as number[][])
    .slice(start, end)
    .filter((primitive) => primitive[AT.type] !== TYPE.group);
  expect(parts.every((primitive) => primitive.length === STRIDE)).toBe(true);
  return parts.map(extentOf);
}

function modelled(name: string): Extent {
  const extents = modelledParts(name);
  return {
    low: [0, 1, 2].map((i) => Math.min(...extents.map(({ low }) => low[i]))),
    high: [0, 1, 2].map((i) => Math.max(...extents.map(({ high }) => high[i]))),
  };
}

/** Projected px per unit of the models' height. */
const PX_PER_UNIT = 48 * Math.sqrt(1.5);

describe("the art tool's room", () => {
  it("paints both hotpots clear of the fridge, which is painted over the stove's end", () => {
    // Its upper body as tools/art paints it, above the counter's height.
    const painted = hitShape({ x0: 8.05, x1: 8.95, y0: 0.7, y1: 1.95, base: 29, height: 80 });
    for (const name of ["shop-pot-front", "shop-pot-back"]) {
      const { low, high } = modelled(name);
      const [x, y] = [0, 1].map((i) => (low[i] + high[i]) / 2);
      const rim = [-0.15, 0, 0.15].map((across) => raised(x + across, y - across, 41));
      expect([name, rim.filter(painted)]).toEqual([name, []]);
    }
  });

  it.each(Object.keys(PIECES) as (keyof typeof PIECES)[])("keeps %s inside the outline that takes its hits", (name) => {
    const bulks: readonly Bulk[] = [PIECES[name]].flat();
    // Rounding in the models' centres and half sizes.
    const near = 1e-9;
    const holds = ({ low, high }: Extent, { x0, x1, y0, y1, base = 0, height }: Bulk) =>
      low[0] >= x0 - near &&
      high[0] <= x1 + near &&
      low[1] >= y0 - near &&
      high[1] <= y1 + near &&
      // Slanted stool legs end a hair under the floor.
      low[2] * PX_PER_UNIT >= base - 0.6 &&
      high[2] * PX_PER_UNIT <= height + 0.01;
    const outside = modelledParts(name)
      .filter((part) => !bulks.some((bulk) => holds(part, bulk)))
      .map(({ low, high }) => `${low.map((v) => v.toFixed(3))} to ${high.map((v) => v.toFixed(3))}`);
    expect(outside).toEqual([]);
  });

  it("models the boxes for their own picture alone, so they never shade the room", () => {
    const names = (sprite?: string) => Object.keys(shopModel(sprite).pieces);
    expect(names()).not.toContain("shop-boxes");
    expect(names("shop-boxes")).not.toContain("shop-pallet");
    const bare = shopModel().scene.primitives.length;
    expect(shopModel("shop-boxes").scene.primitives.length).toBeGreaterThan(bare);
  });

  it.each([
    ["shop-sign-closed", 45],
    ["shop-sign-open", 45],
    ["shop-desk", 60],
    ["shop-pallet", 10],
    ["shop-boxes", 50],
    ["shop-bin", 45],
  ] as const)("keeps %s no taller than %i px", (name, tallest) => {
    expect(modelled(name).high[2] * PX_PER_UNIT).toBeLessThanOrEqual(tallest);
  });

  it("keeps the walls within 80 px of the floor", () => {
    expect(modelled("shop-room").high[2] * PX_PER_UNIT).toBeLessThanOrEqual(80);
  });
});
