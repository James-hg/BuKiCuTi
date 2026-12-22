import { describe, expect, it } from "vitest";
import { shop, street } from "../content/scenes";
import type { Point, Size } from "../types";
import { cellCenter, toCell } from "../world/grid";
import {
  besidePanel,
  clampCamera,
  fit,
  glide,
  panBy,
  reveal,
  toScreen,
  toWorld,
  zoomAt,
  zoomWithin,
  type Box,
  type Camera,
} from "./camera";
import { FRIDGE_VIEW } from "./door";
import { project, unproject } from "./projection";

const laptop: Size = { width: 1280, height: 720 };
const desktop: Size = { width: 1440, height: 900 };
const narrow: Size = { width: 600, height: 900 };

const { width, height } = street.size;
const groundCorners: Point[] = [
  { x: 0, y: 0 },
  { x: width, y: 0 },
  { x: width, y: height },
  { x: 0, y: height },
];
/** Just in front of the teal door. */
const door = cellCenter(street.sites[0].approach);

/** The camera at a multiple of fit, looking at a world point. */
function at(times: number, focus: Point, view: Size): Camera {
  return { centerPx: project(focus), zoom: fit(street, view).zoom * times };
}

function expectNear(actual: Point, expected: Point) {
  expect(actual.x).toBeCloseTo(expected.x, 6);
  expect(actual.y).toBeCloseTo(expected.y, 6);
}

describe("screen transform", () => {
  const camera: Camera = { centerPx: { x: 100, y: 300 }, zoom: 2 };

  it("puts the camera center at the middle of the view", () => {
    expectNear(toScreen(unproject(camera.centerPx), camera, laptop), {
      x: 640,
      y: 360,
    });
  });

  it("scales projected offsets by the zoom", () => {
    // World (1,0) projects to (48,24).
    expect(toScreen({ x: 1, y: 0 }, camera, laptop)).toEqual({
      x: 640 + (48 - 100) * 2,
      y: 360 + (24 - 300) * 2,
    });
  });

  it("inverts", () => {
    const world = { x: 3.25, y: 9.75 };
    expectNear(
      toWorld(toScreen(world, camera, laptop), camera, laptop),
      world,
    );
  });
});

describe("fit", () => {
  it.each([laptop, desktop, narrow])(
    "shows the whole ground with a 32 px margin at %o",
    (view) => {
      const camera = fit(street, view);
      const corners = groundCorners.map((c) => toScreen(c, camera, view));
      const left = Math.min(...corners.map((c) => c.x));
      const right = Math.max(...corners.map((c) => c.x));
      const top = Math.min(...corners.map((c) => c.y));
      const bottom = Math.max(...corners.map((c) => c.y));

      expect(left).toBeGreaterThanOrEqual(32 - 1e-6);
      expect(top).toBeGreaterThanOrEqual(32 - 1e-6);
      expect(view.width - right).toBeGreaterThanOrEqual(32 - 1e-6);
      expect(view.height - bottom).toBeGreaterThanOrEqual(32 - 1e-6);
      const tree = toScreen(unproject({ x: -223, y: -70 }), camera, view);
      const curb = toScreen(unproject({ x: -624, y: 320 }), camera, view);
      expect(tree.y).toBeGreaterThanOrEqual(32 - 1e-6);
      expect(curb.x).toBeGreaterThanOrEqual(32 - 1e-6);
      expect(Math.min(tree.y, curb.x)).toBeCloseTo(32, 6);
    },
  );

  it.each([
    [laptop, 656 / 774],
    [desktop, 1376 / 1400],
  ])("centers the entire painted street at %o", (view, zoom) => {
    expect(fit(street, view)).toEqual({ centerPx: { x: 76, y: 317 }, zoom });
  });

  it("stays usable in a view smaller than its margins", () => {
    const { zoom } = fit(street, { width: 0, height: 0 });
    expect(zoom).toBeGreaterThan(0);
    expect(Number.isFinite(zoom)).toBe(true);
  });
});

describe("picking", () => {
  it.each([1, 2, 3])("round-trips every cell at %i× fit", (times) => {
    for (const view of [laptop, desktop]) {
      const camera = at(times, { x: 6.3, y: 7.1 }, view);
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          for (const [dx, dy] of [[0.5, 0.5], [0.02, 0.02], [0.98, 0.98], [0.02, 0.98]]) {
            const screen = toScreen({ x: x + dx, y: y + dy }, camera, view);
            expect(toCell(toWorld(screen, camera, view))).toEqual({ x, y });
          }
        }
      }
    }
  });
});

describe("zoomAt", () => {
  it("applies exactly the factor given, with no limits of its own", () => {
    const camera = at(1, door, laptop);
    const cursor = { x: 10, y: 20 };
    expect(zoomAt(camera, cursor, 100, laptop).zoom).toBe(camera.zoom * 100);
    expect(zoomAt(camera, cursor, 0.01, laptop).zoom).toBe(camera.zoom * 0.01);
  });
});

describe("zoomWithin", () => {
  it("keeps the point under the cursor within 1 CSS px", () => {
    let camera = at(1.5, { x: 7, y: 8 }, laptop);
    const cursor = toScreen(door, camera, laptop);
    for (const factor of [1.16, 1.16, 1.16, 0.86, 1.3, 0.9]) {
      camera = zoomWithin(camera, cursor, factor, street, laptop);
      const moved = toScreen(door, camera, laptop);
      expect(Math.hypot(moved.x - cursor.x, moved.y - cursor.y)).toBeLessThan(1);
    }
    expect(camera.zoom).not.toBe(at(1.5, door, laptop).zoom);
  });

  const corner = { x: 12, y: 700 };

  it("does not move the view when zooming out at fit", () => {
    const camera = fit(street, laptop);
    let held = camera;
    for (let i = 0; i < 20; i++) {
      held = zoomWithin(held, corner, 0.86, street, laptop);
    }
    expect(held).toEqual(camera);
  });

  it("does not move the view when zooming in at 3× fit", () => {
    let camera = at(1, door, laptop);
    for (let i = 0; i < 20; i++) {
      camera = zoomWithin(camera, { x: 700, y: 400 }, 1.16, street, laptop);
    }
    expect(camera.zoom).toBeCloseTo(fit(street, laptop).zoom * 3, 9);
    let held = camera;
    for (let i = 0; i < 20; i++) {
      held = zoomWithin(held, corner, 1.16, street, laptop);
    }
    expect(held.zoom).toBeCloseTo(camera.zoom, 9);
    expectNear(held.centerPx, camera.centerPx);
  });

  it("stops exactly at a limit from just short of it, anchored", () => {
    const camera = at(2.9, door, laptop);
    const cursor = { x: 700, y: 380 };
    const before = toWorld(cursor, camera, laptop);
    const after = zoomWithin(camera, cursor, 2, street, laptop);
    expect(after.zoom).toBeCloseTo(fit(street, laptop).zoom * 3, 9);
    expectNear(toScreen(before, after, laptop), cursor);
  });
});

describe("panBy", () => {
  it("makes the scene follow the drag", () => {
    const camera = at(2, door, laptop);
    const before = toScreen(door, camera, laptop);
    const after = toScreen(door, panBy(camera, { x: 30, y: -12 }), laptop);
    expectNear(after, { x: before.x + 30, y: before.y - 12 });
  });
});

describe("clampCamera", () => {
  it("leaves a camera inside the limits untouched", () => {
    const camera = at(2, { x: 3.1, y: 9.7 }, laptop);
    expect(clampCamera(camera, street, laptop)).toEqual(camera);
  });

  it.each([
    { x: 1e6, y: 0 },
    { x: -1e6, y: 0 },
    { x: 0, y: 1e6 },
    { x: 0, y: -1e6 },
  ])("keeps the view middle over the ground after a drag of %o", (delta) => {
    const camera = at(3, door, laptop);
    const clamped = clampCamera(panBy(camera, delta), street, laptop);
    const focus = unproject(clamped.centerPx);
    expect(focus.x).toBeGreaterThanOrEqual(-1e-9);
    expect(focus.x).toBeLessThanOrEqual(width + 1e-9);
    expect(focus.y).toBeGreaterThanOrEqual(-1e-9);
    expect(focus.y).toBeLessThanOrEqual(height + 1e-9);
    expect(clamped.zoom).toBe(camera.zoom);
  });

  it.each(groundCorners)("can center the ground corner %o", (corner) => {
    const camera = at(3, corner, laptop);
    expectNear(clampCamera(camera, street, laptop).centerPx, camera.centerPx);
  });

  it("holds zoom between fit and 3× fit", () => {
    const base = fit(street, laptop).zoom;
    expect(clampCamera(at(0.2, door, laptop), street, laptop).zoom).toBe(base);
    expect(clampCamera(at(9, door, laptop), street, laptop).zoom).toBe(base * 3);
  });

  it("keeps the focus across a resize and applies the new limits", () => {
    const camera = at(1, door, laptop);
    // A bigger view has a bigger fit zoom, so the old zoom is now too far out.
    const grown = clampCamera(camera, street, desktop);
    expect(grown.centerPx).toEqual(camera.centerPx);
    expect(grown.zoom).toBe(fit(street, desktop).zoom);
    // A smaller view allows the old zoom as it is.
    expect(clampCamera(grown, street, laptop)).toEqual(grown);
  });
});

describe("fit in the shop", () => {
  /** Projected px of wall the camera has to leave room for. */
  const wall = 90;
  const corners: Point[] = [
    { x: 0, y: 0 },
    { x: shop.size.width, y: 0 },
    { x: shop.size.width, y: shop.size.height },
    { x: 0, y: shop.size.height },
  ];

  const full: Size = { width: 1920, height: 1080 };

  it.each([
    [laptop, 656 / 556],
    [desktop, 836 / 556],
    [full, 1016 / 556],
  ])("centers the room, its walls and its slab at %o", (view, zoom) => {
    const camera = fit(shop, view);
    expect(camera.centerPx).toEqual({ x: 48, y: 182 });
    expect(camera.zoom).toBeCloseTo(zoom, 9);
  });

  it.each([laptop, desktop, full])(
    "keeps the tip of the floor slab inside the margin at %o",
    (view) => {
      const camera = fit(shop, view);
      // The slab runs 0.15 tiles past the floor and 12 px below it.
      const tip = { x: shop.size.width + 0.15, y: shop.size.height + 0.15 };
      const bottom = toScreen(tip, camera, view).y + 12 * camera.zoom;
      expect(bottom).toBeLessThanOrEqual(view.height - 32 + 1e-6);
    },
  );

  it.each([laptop, desktop, narrow, { width: 1600, height: 500 }])(
    "keeps the wall top and every corner inside the margin at %o",
    (view) => {
      const camera = fit(shop, view);
      const ground = corners.map((c) => toScreen(c, camera, view));
      const top = toScreen(corners[0], camera, view).y - wall * camera.zoom;

      expect(top).toBeGreaterThanOrEqual(32 - 1e-6);
      for (const point of ground) {
        expect(point.x).toBeGreaterThanOrEqual(32 - 1e-6);
        expect(point.x).toBeLessThanOrEqual(view.width - 32 + 1e-6);
        expect(point.y).toBeLessThanOrEqual(view.height - 32 + 1e-6);
      }
    },
  );

  it("survives clamping, so a fitted view does not jump", () => {
    const camera = fit(shop, laptop);
    expect(clampCamera(camera, shop, laptop)).toEqual(camera);
  });

  it("holds zoom between the new fit and 3× that", () => {
    const base = fit(shop, laptop);
    const clamped = (times: number) =>
      clampCamera({ ...base, zoom: base.zoom * times }, shop, laptop).zoom;
    expect(clamped(0.2)).toBe(base.zoom);
    expect(clamped(9)).toBe(base.zoom * 3);

    const wheeled = zoomWithin(base, { x: 640, y: 360 }, 100, shop, laptop);
    expect(wheeled.zoom).toBeCloseTo(base.zoom * 3, 9);
  });
});

describe("glide", () => {
  const from: Camera = { centerPx: { x: 100, y: 200 }, zoom: 1 };
  const to: Camera = { centerPx: { x: 300, y: -40 }, zoom: 4 };

  it("returns each end as the same object", () => {
    expect(glide(from, to, 0)).toBe(from);
    expect(glide(from, to, 1)).toBe(to);
  });

  it("moves the center evenly and the zoom by equal ratios", () => {
    expect(glide(from, to, 0.5)).toEqual({ centerPx: { x: 200, y: 80 }, zoom: 2 });
    expect(glide(to, from, 0.5)).toEqual({ centerPx: { x: 200, y: 80 }, zoom: 2 });
  });

  it("holds a share outside 0 to 1 at the nearer end", () => {
    expect(glide(from, to, -0.2)).toBe(from);
    expect(glide(from, to, 1.7)).toBe(to);
  });

  it.each([NaN, Infinity, -Infinity])("arrives for a share of %s", (share) => {
    expect(glide(from, to, share)).toBe(to);
  });

  it("leaves both cameras alone", () => {
    const ends = structuredClone([from, to]);
    glide(from, to, 0.3);
    expect([from, to]).toEqual(ends);
  });
});

describe("besidePanel", () => {
  it.each([
    ["leaves out 340 px at the right", { width: 1280, height: 720 }, 940, 720],
    ["does so down to 700 px wide", { width: 700, height: 900 }, 360, 900],
    ["leaves the top 30% below that", { width: 699, height: 900 }, 699, 270],
  ])("%s", (_, view, right, bottom) => {
    const clear = besidePanel(view);
    expect(clear).toMatchObject({ left: 0, top: 0, right });
    expect(clear.bottom).toBeCloseTo(bottom);
  });
});

describe("reveal", () => {
  const view: Size = { width: 1000, height: 800 };
  const clear: Box = { left: 20, top: 20, right: 620, bottom: 780 };
  const camera: Camera = { centerPx: { x: 0, y: 0 }, zoom: 2 };

  /** Where `box` shows through `shown`, in CSS px. */
  function onScreen(box: Box, shown: Camera, size: Size = view): Box {
    const start = toScreen(unproject({ x: box.left, y: box.top }), shown, size);
    const end = toScreen(unproject({ x: box.right, y: box.bottom }), shown, size);
    return { left: start.x, top: start.y, right: end.x, bottom: end.y };
  }

  it("returns the same camera for a box already clear", () => {
    expect(reveal(camera, { left: -100, top: -50, right: 0, bottom: 50 }, clear, view)).toBe(camera);
    // Touching the edges on every side is still clear.
    expect(reveal(camera, { left: -240, top: -190, right: 60, bottom: 190 }, clear, view)).toBe(camera);
  });

  it("moves only the axis that needs it, just far enough", () => {
    const box = { left: 50, top: 0, right: 150, bottom: 40 };
    const shown = reveal(camera, box, clear, view);
    // Its right edge was at 800 px and must be at 620.
    expect(shown).toEqual({ centerPx: { x: 90, y: 0 }, zoom: 2 });
    expect(onScreen(box, shown).right).toBeCloseTo(620);
  });

  it("moves both axes, towards either end", () => {
    const box = { left: -400, top: 250, right: -300, bottom: 300 };
    const at = onScreen(box, reveal(camera, box, clear, view));
    expect(at.left).toBeCloseTo(20);
    expect(at.bottom).toBeCloseTo(780);
  });

  it("centers a box that is too long for an axis, on that axis alone", () => {
    const box = { left: 0, top: 0, right: 400, bottom: 40 };
    const shown = reveal(camera, box, clear, view);
    const at = onScreen(box, shown);
    expect((at.left + at.right) / 2).toBeCloseTo(320);
    expect(shown.centerPx.y).toBe(0);
  });

  it.each([
    ["1280×720", laptop],
    ["1440×900", desktop],
  ])("clears the fridge beside the panel at %s, at fit and at 3×", (_, size) => {
    const free = besidePanel(size);
    const base = fit(shop, size);
    for (const times of [1, 3]) {
      const from = { ...base, zoom: base.zoom * times };
      const at = onScreen(FRIDGE_VIEW, reveal(from, FRIDGE_VIEW, free, size), size);
      expect(at.left).toBeGreaterThanOrEqual(-1e-6);
      expect(at.top).toBeGreaterThanOrEqual(-1e-6);
      expect(at.right).toBeLessThanOrEqual(free.right + 1e-6);
      expect(at.bottom).toBeLessThanOrEqual(free.bottom + 1e-6);
    }
  });
});
