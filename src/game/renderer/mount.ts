import type { Application, Graphics } from "pixi.js";

const PINE = 0x163c34;
const BRASS = 0xe9b95c;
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
    const pixi = await import("pixi.js");
    if (disposed) return;

    const app = new pixi.Application();
    await app.init({
      resizeTo: host,
      autoDensity: true,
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

    const marker = drawCenterMarker(new pixi.Graphics());
    app.stage.addChild(marker);
    keepCentered(app, marker);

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

/** Temporary sizing check. S1-003 replaces it with the street. */
function drawCenterMarker(marker: Graphics): Graphics {
  return marker
    .circle(0, 0, 14)
    .moveTo(-24, 0)
    .lineTo(24, 0)
    .moveTo(0, -24)
    .lineTo(0, 24)
    .stroke({ width: 2, color: BRASS });
}

function keepCentered(app: Application, marker: Graphics): void {
  const place = () =>
    marker.position.set(app.screen.width / 2, app.screen.height / 2);
  app.renderer.on("resize", place);
  place();
}
