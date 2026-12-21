import type { Point, Scene, Size } from "../types";
import { project, unproject } from "./projection";

/** The projected pixel at the middle of the view, and CSS px per projected px. */
export type Camera = Readonly<{ centerPx: Point; zoom: number }>;

/** CSS px of clear space around the ground at fit. */
const FIT_MARGIN_PX = 32;
/** The closest zoom, as a multiple of fit. */
const MAX_ZOOM_OF_FIT = 3;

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

/** The whole ground, centered, with a margin. */
export function fit(scene: Scene, view: Size): Camera {
  const { width, height } = scene.size;
  // The ground is a diamond: these opposite corners give its bounding box.
  const across =
    project({ x: width, y: 0 }).x - project({ x: 0, y: height }).x;
  const down = project({ x: width, y: height }).y - project({ x: 0, y: 0 }).y;
  const room = (side: number) => Math.max(side - 2 * FIT_MARGIN_PX, 1);
  return {
    centerPx: project({ x: width / 2, y: height / 2 }),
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
