import type { Application, Container } from "pixi.js";
import { street } from "../content/scenes";
import type { Size } from "../types";
import { project } from "./projection";

const PINE = 0x163c34;
const MAX_RESOLUTION = 2;

/**
 * Starts one Pixi application inside `host` and returns its handle immediately.
 * The canvas is attached only once it is ready to show, so an empty host means
 * "still loading or failed". `onError` is never called after `dispose`.
 */
export function mountGame(
  host: HTMLElement,
  onError: (message: string) => void,
): { dispose(): void } {
  let disposed = false;
  let teardown: (() => void) | null = null;

  const release = () => {
    const run = teardown;
    teardown = null;
    run?.();
  };

  const start = async () => {
    // Both load on demand so Pixi stays out of server rendering.
    const [pixi, { drawStreet }] = await Promise.all([
      import("pixi.js"),
      import("./street"),
    ]);
    if (disposed) return;

    const app = new pixi.Application();
    await app.init({
      resizeTo: host,
      autoDensity: true,
      antialias: true,
      resolution: Math.min(window.devicePixelRatio || 1, MAX_RESOLUTION),
      background: PINE,
    });

    // Pixi's resizeTo only reacts to window resizes, so watch the host as well.
    const observer = new ResizeObserver(() => app.resize());
    teardown = () => {
      observer.disconnect();
      app.destroy({ removeView: true }, { children: true });
    };
    // Unmounted while init was pending: an Application is only safe to destroy now.
    if (disposed) return release();

    // The world container. Screen-space overlays would be its siblings.
    const world = drawStreet(street);
    app.stage.addChild(world);
    keepCentered(app, world, street.size);

    app.canvas.style.display = "block";
    host.appendChild(app.canvas);
    observer.observe(host);
  };

  start().catch((error: unknown) => {
    release();
    if (disposed) return;
    console.error("Game surface failed to start", error);
    onError("The game view could not start.");
  });

  return {
    dispose() {
      disposed = true;
      release();
    },
  };
}

/** Centers the block at zoom 1. S1-004 replaces this with the camera. */
function keepCentered(app: Application, world: Container, size: Size): void {
  const middle = project({ x: size.width / 2, y: size.height / 2 });
  const place = () =>
    world.position.set(
      Math.round(app.screen.width / 2 - middle.x),
      Math.round(app.screen.height / 2 - middle.y),
    );
  app.renderer.on("resize", place);
  place();
}
