import type { Point, Scene, SceneId, Size } from "../types";
import { project, unproject } from "./projection";

/** The projected pixel at the middle of the view, and CSS px per projected px. */
export type Camera = Readonly<{ centerPx: Point; zoom: number }>;

/** A rectangle, in whichever px its use names. */
export type Box = Readonly<{
  left: number;
  top: number;
  right: number;
  bottom: number;
}>;

/**
 * What the fridge panel covers: this many CSS px at the right, or this share of
 * the height at the bottom in a view narrower than `sheetBelow`.
 * FridgePanel.module.css sets the same numbers.
 */
const PANEL = { width: 340, sheetBelow: 700, sheetShare: 0.7 };

/** CSS px of clear space around the scene at fit. */
const FIT_MARGIN_PX = 32;
/** The closest zoom, as a multiple of fit. */
const MAX_ZOOM_OF_FIT = 3;
/** Projected px of wall standing above the ground's north corner. */
const HEADROOM: Record<SceneId, number> = { street: 0, shop: 90 };
/** Projected px of floor slab hanging below the ground's south corner. */
const FOOTROOM: Record<SceneId, number> = { street: 0, shop: 22 };

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

/** World tiles → CSS px from the view's top-left corner. */
export function toScreen(world: Point, camera: Camera, view: Size): Point {
  const px = project(world);
  return {
    x: view.width / 2 + (px.x - camera.centerPx.x) * camera.zoom,
    y: view.height / 2 + (px.y - camera.centerPx.y) * camera.zoom,
  };
}

/** CSS px from the view's top-left corner → world tiles. */
export function toWorld(screen: Point, camera: Camera, view: Size): Point {
  return unproject({
    x: camera.centerPx.x + (screen.x - view.width / 2) / camera.zoom,
    y: camera.centerPx.y + (screen.y - view.height / 2) / camera.zoom,
  });
}

/** Scales by exactly `factor`, keeping whatever is under `cursor` in place. */
export function zoomAt(
  camera: Camera,
  cursor: Point,
  factor: number,
  view: Size,
): Camera {
  const zoom = camera.zoom * factor;
  // Exactly zero for a factor of 1, so a view held at a limit cannot drift.
  const shift = 1 / camera.zoom - 1 / zoom;
  return {
    centerPx: {
      x: camera.centerPx.x + (cursor.x - view.width / 2) * shift,
      y: camera.centerPx.y + (cursor.y - view.height / 2) * shift,
    },
    zoom,
  };
}

/** The whole ground, its walls and its slab, centered, with a margin. */
export function fit(scene: Scene, view: Size): Camera {
  const { width, height } = scene.size;
  // The ground is a diamond: these opposite corners give its bounding box.
  const across =
    project({ x: width, y: 0 }).x - project({ x: 0, y: height }).x;
  const headroom = HEADROOM[scene.id];
  const footroom = FOOTROOM[scene.id];
  const ground =
    project({ x: width, y: height }).y - project({ x: 0, y: 0 }).y;
  const down = ground + headroom + footroom;
  const room = (side: number) => Math.max(side - 2 * FIT_MARGIN_PX, 1);
  const middle = project({ x: width / 2, y: height / 2 });
  return {
    centerPx: { x: middle.x, y: middle.y + (footroom - headroom) / 2 },
    zoom: Math.min(room(view.width) / across, room(view.height) / down),
  };
}

function limitZoom(zoom: number, scene: Scene, view: Size): number {
  const min = fit(scene, view).zoom;
  return clamp(zoom, min, min * MAX_ZOOM_OF_FIT);
}

/**
 * Holds zoom between fit and 3× fit, and the middle of the view over the
 * ground: any tile can be centered and the block can never be lost.
 */
export function clampCamera(
  camera: Camera,
  scene: Scene,
  view: Size,
): Camera {
  const focus = unproject(camera.centerPx);
  const x = clamp(focus.x, 0, scene.size.width);
  const y = clamp(focus.y, 0, scene.size.height);
  const inside = x === focus.x && y === focus.y;
  return {
    // Keep the original when inside, to avoid rounding it on every call.
    centerPx: inside ? camera.centerPx : project({ x, y }),
    zoom: limitZoom(camera.zoom, scene, view),
  };
}

/**
 * A wheel or pinch step held to the limits. The factor is limited before
 * zooming: limiting the zoom afterwards would slide the view at each end.
 */
export function zoomWithin(
  camera: Camera,
  cursor: Point,
  factor: number,
  scene: Scene,
  view: Size,
): Camera {
  const allowed = limitZoom(camera.zoom * factor, scene, view) / camera.zoom;
  return clampCamera(zoomAt(camera, cursor, allowed, view), scene, view);
}

/** The scene follows a drag of `delta` CSS px. */
export function panBy(camera: Camera, delta: Point): Camera {
  return {
    centerPx: {
      x: camera.centerPx.x - delta.x / camera.zoom,
      y: camera.centerPx.y - delta.y / camera.zoom,
    },
    zoom: camera.zoom,
  };
}

/**
 * The view part way from one camera to another: the center moves evenly and
 * the zoom by equal ratios. `share` 0 returns `from` and 1 returns `to`, both
 * as the same object. Easing is the caller's job.
 */
export function glide(from: Camera, to: Camera, share: number): Camera {
  // A bad clock must never strand the view part way.
  const t = Number.isFinite(share) ? clamp(share, 0, 1) : 1;
  if (t === 0) return from;
  if (t === 1) return to;
  const between = (a: number, b: number) => a + (b - a) * t;
  return {
    centerPx: {
      x: between(from.centerPx.x, to.centerPx.x),
      y: between(from.centerPx.y, to.centerPx.y),
    },
    zoom: from.zoom * (to.zoom / from.zoom) ** t,
  };
}

/** The part of the view the open fridge panel leaves free, in CSS px. */
export function besidePanel({ width, height }: Size): Box {
  return width < PANEL.sheetBelow
    ? { left: 0, top: 0, right: width, bottom: height * (1 - PANEL.sheetShare) }
    : { left: 0, top: 0, right: width - PANEL.width, bottom: height };
}

/** How far to move `from`–`to` so it lies in `min`–`max`, or centers if too long. */
function shiftInto(from: number, to: number, min: number, max: number): number {
  if (to - from > max - min) return (min + max - from - to) / 2;
  if (from < min) return min - from;
  return to > max ? max - to : 0;
}

/**
 * The least shift, at the same zoom, that puts `box` (projected px) inside
 * `clear` (CSS px). Centers it on an axis where it cannot fit. Returns the same
 * camera when nothing has to move.
 */
export function reveal(
  camera: Camera,
  box: Box,
  clear: Box,
  view: Size,
): Camera {
  const { centerPx, zoom } = camera;
  const across = (px: number) => view.width / 2 + (px - centerPx.x) * zoom;
  const down = (px: number) => view.height / 2 + (px - centerPx.y) * zoom;
  const x = shiftInto(across(box.left), across(box.right), clear.left, clear.right);
  const y = shiftInto(down(box.top), down(box.bottom), clear.top, clear.bottom);
  return x || y ? panBy(camera, { x, y }) : camera;
}
