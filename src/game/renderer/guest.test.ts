import { Container, type Sprite } from "pixi.js";
import { describe, expect, it } from "vitest";
import actorFigure from "../../../public/art/figure.json";
import seated0 from "../../../public/art/guest-0-seated.json";
import standing0 from "../../../public/art/guest-0.json";
import seated1 from "../../../public/art/guest-1-seated.json";
import standing1 from "../../../public/art/guest-1.json";
import seated2 from "../../../public/art/guest-2-seated.json";
import standing2 from "../../../public/art/guest-2.json";
import table from "../../../public/art/sprites.json";
import { AT, TYPE } from "../../../tools/art/scene.js";
import { shopModel } from "../../../tools/art/shop.js";
import { guestPlaces, shop } from "../content/scenes";
import { cellCenter } from "../world/grid";
import { isWalkable } from "../world/path";
import type { Cell, Point } from "../types";
import { ACTOR_BODY, drawActor, placeActor } from "./actor";
import { loadFakeArt } from "./art.fake";
import { drawGuest, GUEST_BODY, isGuestHit, type GuestLook } from "./guest";
import { hitShape } from "./kitchen";
import { project, unproject } from "./projection";
import { drawShop, setTable, type TableState } from "./shop";

loadFakeArt();

const LOOKS: readonly GuestLook[] = [0, 1, 2];
const STANDING = [standing0, standing1, standing2];
const SEATED = [seated0, seated1, seated2];

/** The painted px of a mask the art tool wrote, from the crop's own origin. */
function painted(mask: string[], name: keyof typeof table.sprites): Point[] {
  const [left, top] = table.sprites[name].crop;
  return mask.flatMap((row, y) =>
    [...row].flatMap((mark, x) => (mark === "#" ? [{ x: left + x + 0.5, y: top + y + 0.5 }] : [])),
  );
}

const standing = (look: GuestLook) => painted(STANDING[look], `guest-${look}`);
/** In the room's own projected px, not from the feet. */
const sitting = (look: GuestLook) => painted(SEATED[look], `guest-${look}-seated`);

const span = (values: readonly number[]) => [Math.min(...values), Math.max(...values)];

/** Which of a guest's two poses show, and the pictures in each. */
const poses = (art: Container) =>
  (art.children as Container[])
    .filter((pose) => pose.visible)
    .map((pose) => [pose.label, pose.children.map((picture) => picture.label)]);

describe("drawGuest", () => {
  it.each(LOOKS)("stands look %i when drawn, on the shopkeeper's shadow", (look) => {
    expect(poses(drawGuest(look))).toEqual([["standing", ["shadow", `guest-${look}`]]]);
  });

  it.each(LOOKS)("shows look %i in exactly one pose, however often it changes", (look) => {
    const art = drawGuest(look);
    for (const seated of [true, true, false, false, true, false, true]) {
      art.setSeated(seated);
      expect(poses(art)).toEqual(
        seated
          ? [["seated", [`guest-${look}-seated`]]]
          : [["standing", ["shadow", `guest-${look}`]]],
      );
    }
  });

  it.each(LOOKS)("puts look %i on the stool where it was painted", (look) => {
    const art = drawGuest(look);
    art.setSeated(true);
    placeActor(art, guestPlaces.seat);
    const pose = art.getChildByLabel("seated")!;
    const [left, top] = table.sprites[`guest-${look}-seated`].crop;
    for (const sprite of pose.getChildByLabel(`guest-${look}-seated`)!.children as Sprite[]) {
      expect(art.x + pose.x + sprite.x).toBeCloseTo(left);
      expect(art.y + pose.y + sprite.y).toBeCloseTo(top);
    }
  });

  it.each(LOOKS)("is as tall as the shopkeeper: look %i", (look) => {
    const [top] = span(standing(look).map(({ y }) => y));
    const [actorTop] = span(painted(actorFigure, "actor").map(({ y }) => y));
    expect(Math.abs(top - actorTop)).toBeLessThanOrEqual(4);
  });
});

describe("tapping a waiting guest", () => {
  it.each(LOOKS)("takes every painted px of look %i", (look) => {
    const pixels = standing(look);
    expect(pixels.length).toBeGreaterThan(500);
    expect(pixels.filter((px) => !isGuestHit(px))).toEqual([]);
  });

  it.each(LOOKS)("has its body points on the paint of look %i", (look) => {
    const on = ({ x, y }: Point) =>
      standing(look).some((px) => Math.abs(px.x - x) <= 1 && Math.abs(px.y - y) <= 1);
    expect(GUEST_BODY.length).toBeGreaterThan(3);
    expect(GUEST_BODY.filter((point) => !on(point))).toEqual([]);
  });

  it.each([
    { x: -20, y: -30 },
    { x: 20, y: -30 },
    { x: 0, y: -70 },
    { x: 0, y: 8 },
  ])("leaves the floor and air at $x, $y alone", (px) => {
    expect(isGuestHit(px)).toBe(false);
  });
});

/** A room with a guest of this look seated, its props in the order drawn. */
function seatedRoom(look: GuestLook, state: TableState) {
  const room = drawShop(shop);
  setTable(room, state);
  const art = drawGuest(look);
  art.setSeated(true);
  placeActor(art, guestPlaces.seat);
  const props = room.getChildByLabel("props") as Container;
  props.addChild(art);
  props.sortChildren();
  return { art, order: props.children.map(({ label }) => label) };
}

/** Projected px per unit of the models' height. */
const PX_PER_UNIT = 48 * Math.sqrt(1.5);

/** Whether a px is on the screen outline of anything the table's picture paints. */
function tablePaint(state: TableState): (px: Point) => boolean {
  const name = state === "bare" ? "shop-table" : `shop-table-${state}`;
  const { scene, pieces } = shopModel(name);
  const [start, end] = (pieces as Record<string, number[]>)[name];
  const shapes = (scene.primitives as unknown as number[][])
    .slice(start, end)
    .filter((part) => part[AT.type] !== TYPE.group)
    .map((part) => {
      // Everything on the table is small and about upright, so a box round it does.
      const [x, y, z] = part;
      const [a, b, c, radius] = part.slice(8, 12);
      const round = part[AT.type] === TYPE.box ? radius : 0;
      const [wide, deep, tall] =
        part[AT.type] === TYPE.cylinder ? [Math.max(a, b), Math.max(a, b), c] : [a, b, c];
      return hitShape({
        x0: x - wide - round,
        x1: x + wide + round,
        y0: y - deep - round,
        y1: y + deep + round,
        base: (z - tall - round) * PX_PER_UNIT,
        height: (z + tall + round) * PX_PER_UNIT,
      });
    });
  return (px) => shapes.some((covers) => covers(px));
}

describe.each(["bare", "laid", "dirty"] as const)("a guest seated at the %s table", (state) => {
  const covers = tablePaint(state);

  it.each(LOOKS)("is drawn after the west stool and before the table: look %i", (look) => {
    const { order } = seatedRoom(look, state);
    expect(order.indexOf("stool")).toBeLessThan(order.indexOf(`guest-${look}`));
    expect(order.indexOf(`guest-${look}`)).toBeLessThan(order.indexOf("table"));
  });

  it.each(LOOKS)("has nothing of the table over the head, and legs under it: look %i", (look) => {
    const pixels = sitting(look);
    const [top, bottom] = span(pixels.map(({ y }) => y));
    const head = pixels.filter(({ y }) => y < top + 18);
    expect(head.length).toBeGreaterThan(80);
    expect(head.filter(covers)).toEqual([]);
    const legs = pixels.filter(({ y }) => y > bottom - 20);
    expect(legs.filter(covers).length).toBeGreaterThan(legs.length / 3);
  });
});

const walkable: Cell[] = [];
for (let x = 0; x < shop.size.width; x++) {
  for (let y = 0; y < shop.size.height; y++) {
    if (isWalkable(shop, { x, y })) walkable.push({ x, y });
  }
}

describe("a waiting guest and the shopkeeper", () => {
  it.each(guestPlaces.waiting.flatMap((cell) => LOOKS.map((look) => [cell.x, cell.y, look] as const)))(
    "never hides the shopkeeper's head behind the guest on %i,%i, look %i",
    (x, y, look) => {
      const guest = project(cellCenter({ x, y }));
      // Every px of the guest, as a set to look up.
      const paint = new Set(standing(look).map((px) => `${Math.floor(px.x)},${Math.floor(px.y)}`));
      const head = ACTOR_BODY.filter((point) => point.y <= -39);
      const hidden: string[] = [];
      let behind = 0;
      for (let dx = -20; dx <= 20; dx++) {
        for (let dy = -60; dy < 0; dy += 0.5) {
          const feet = { x: guest.x + dx, y: guest.y + dy };
          const at = unproject(feet);
          if (!isWalkable(shop, { x: Math.floor(at.x), y: Math.floor(at.y) })) continue;
          behind++;
          for (const point of head) {
            const px = `${Math.floor(dx + point.x)},${Math.floor(dy + point.y)}`;
            if (paint.has(px)) hidden.push(`${at.x},${at.y}`);
          }
        }
      }
      // Only the guest by the door has floor behind them at all.
      if (x === 1) expect(behind).toBeGreaterThan(0);
      expect(hidden).toEqual([]);
    },
  );

  const order = (props: Container) => {
    props.sortChildren();
    return props.children.map(({ label }) => label);
  };

  it("are drawn by their feet, the nearer one over", () => {
    const cell = walkable[0];
    for (const nearer of [true, false]) {
      const props = new Container({ sortableChildren: true });
      const guest = drawGuest(1);
      const actor = drawActor();
      placeActor(guest, cellCenter(cell));
      placeActor(actor, { x: cell.x + 0.5, y: cell.y + (nearer ? 0.8 : 0.2) });
      props.addChild(guest, actor);
      expect(order(props)).toEqual(nearer ? ["guest-1", "actor"] : ["actor", "guest-1"]);
    }
  });

  it("keep one order while they share a cell's middle", () => {
    const props = new Container({ sortableChildren: true });
    const guest = drawGuest(2);
    const actor = drawActor();
    props.addChild(guest, actor);
    placeActor(guest, cellCenter(walkable[0]));
    placeActor(actor, cellCenter(walkable[0]));
    const first = order(props);
    for (let i = 0; i < 5; i++) {
      placeActor(actor, cellCenter(walkable[0]));
      placeActor(guest, cellCenter(walkable[0]));
      expect(order(props)).toEqual(first);
    }
  });
});
