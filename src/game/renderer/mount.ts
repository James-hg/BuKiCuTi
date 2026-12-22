import type { Application, Container } from "pixi.js";
import { createSession, type Command, type Session } from "../core/session";
import type { Actor, Point, Scene, UiSnapshot } from "../types";
import { toCell } from "../world/grid";
import { nearbySite } from "../world/interaction";
import {
  clampCamera,
  fit,
  panBy,
  toScreen,
  toWorld,
  zoomWithin,
  type Camera,
} from "./camera";
import { bindInput } from "./input";
import { project } from "./projection";

const PINE = 0x163c34;
const MAX_RESOLUTION = 2;
/** Where keys such as Home and E keep their usual text-editing meaning. */
export const FORM_FIELD =
  "input, textarea, select, [contenteditable]:not([contenteditable='false'])";

/**
 * Starts one Pixi application inside `host` and returns its handle immediately.
 * The canvas is attached only once it is ready to show, so an empty host means
 * "still loading or failed". `onUi` gets each new scene or prompt. `dispatch`
 * does nothing until the game is ready. Neither callback runs, and nothing can
 * be dispatched, after `dispose`.
 */
export function mountGame(
  host: HTMLElement,
  onError: (message: string) => void,
  onUi: (state: UiSnapshot) => void,
): { dispose(): void; dispatch(command: Command): void } {
  let disposed = false;
  let teardown: (() => void) | null = null;
  let send: ((command: Command) => void) | null = null;

  const release = () => {
    send = null;
    const run = teardown;
    teardown = null;
    run?.();
  };

  const start = async () => {
    // All load on demand so Pixi stays out of server rendering.
    const [pixi, streetArt, actorArt, doorArt, { createRejectCue }] =
      await Promise.all([
        import("pixi.js"),
        import("./street"),
        import("./actor"),
        import("./door"),
        import("./cue"),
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
    let detachCamera = () => {};
    let stopSession = () => {};
    teardown = () => {
      observer.disconnect();
      detachCamera();
      stopSession();
      app.destroy({ removeView: true }, { children: true });
    };
    // Unmounted while init was pending: an Application is only safe to destroy now.
    if (disposed) return release();

    const { loadArt } = await import("./art");
    await loadArt();
    // Disposed while the sprites loaded: release() has already run.
    if (disposed) return;

    const session = createSession();
    // The world container. Screen-space overlays would be its siblings.
    const world = streetArt.drawStreet(session.scene);
    const shopkeeper = actorArt.drawActor();
    streetArt.addToStreet(world, shopkeeper);
    const entry = session.scene.sites.find(({ id }) => id === "entry")!;
    const glow = doorArt.createDoorGlow(entry.cell);
    streetArt.addToStreet(world, glow.art);
    // Added after the terrain and props, so it draws over them and pans along.
    const cue = createRejectCue();
    world.addChild(cue.art);
    app.stage.addChild(world);

    const publish = whenChanged(onUi);
    const showActor = (actor: Readonly<Actor>) => {
      actorArt.placeActor(shopkeeper, actor.position);
      streetArt.revealBehindRestaurant(world, shopkeeper, actorArt.ACTOR_BODY);
      const prompt = nearbySite(session.scene, actor);
      glow.setReady(prompt?.id === entry.id);
      publish({ scene: session.scene.id, prompt });
    };
    detachCamera = attachCamera(app, world, session.scene, (point) => {
      const px = project(point);
      // The door stands upright, so test its painted frame before the ground.
      const command: Command = doorArt.isDoorHit(entry.cell, px)
        ? { type: "approach", id: entry.id }
        : { type: "walk", goal: toCell(point) };
      // Show a new order at once, so the prompt goes before the first step.
      if (session.dispatch(command)) showActor(session.actor);
      // The clicked spot, not the cell: a roof click picks ground behind it.
      else cue.show(px, world.scale.x);
    });

    app.canvas.style.display = "block";
    host.appendChild(app.canvas);
    observer.observe(host);

    send = (command) => {
      if (session.dispatch(command) && command.type === "interact") glow.flash();
    };
    const onFrame = (seconds: number) => {
      cue.tick(seconds);
      glow.tick(seconds);
    };
    stopSession = runSession(app, session, onFrame, showActor);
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
    dispatch(command) {
      send?.(command);
    },
  };
}

/** Passes on only the snapshots whose scene or prompt differs from the last. */
function whenChanged(
  onUi: (state: UiSnapshot) => void,
): (state: UiSnapshot) => void {
  let sent: UiSnapshot | null = null;
  return (state) => {
    if (sent?.scene === state.scene && sent.prompt === state.prompt) return;
    sent = state;
    onUi(state);
  };
}

/**
 * Runs `session` on Pixi's ticker, its only clock. `onFrame` gets every frame's
 * seconds and `onActor` each change of the actor. A hidden page stops time.
 * Returns the disposer.
 */
function runSession(
  app: Application,
  session: Session,
  onFrame: (seconds: number) => void,
  onActor: (actor: Readonly<Actor>) => void,
): () => void {
  let shown = session.actor;
  onActor(shown);

  const step = () => {
    const seconds = app.ticker.deltaMS / 1000;
    session.tick(seconds);
    onFrame(seconds);
    if (session.actor === shown) return;
    shown = session.actor;
    onActor(shown);
  };

  // Restarting the ticker times from now, so the hidden gap is never walked.
  const onVisibility = () => {
    if (document.hidden) app.ticker.stop();
    else app.ticker.start();
  };

  app.ticker.add(step);
  document.addEventListener("visibilitychange", onVisibility);
  onVisibility();

  return () => {
    document.removeEventListener("visibilitychange", onVisibility);
    app.ticker.remove(step);
  };
}

/**
 * Shows `world` through a camera that follows drags, the wheel and Home. Taps
 * are picked through the same transform that draws. Returns the disposer.
 */
function attachCamera(
  app: Application,
  world: Container,
  scene: Scene,
  onPoint: (world: Point) => void,
): () => void {
  let camera = fit(scene, app.screen);

  const show = (next: Camera) => {
    camera = next;
    // World art is drawn in projected px, whose origin is world (0,0).
    const origin = toScreen({ x: 0, y: 0 }, camera, app.screen);
    world.position.set(origin.x, origin.y);
    world.scale.set(camera.zoom);
  };

  const onResize = () => show(clampCamera(camera, scene, app.screen));

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Home") return;
    // Leave browser shortcuts and text editing alone.
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const { target } = event;
    if (target instanceof Element && target.closest(FORM_FIELD)) return;
    event.preventDefault();
    show(fit(scene, app.screen));
  };

  const unbindInput = bindInput(
    app.canvas,
    (px) => onPoint(toWorld(px, camera, app.screen)),
    (delta) => show(clampCamera(panBy(camera, delta), scene, app.screen)),
    (px, factor) =>
      show(zoomWithin(camera, px, factor, scene, app.screen)),
  );
  app.renderer.on("resize", onResize);
  window.addEventListener("keydown", onKeyDown);
  show(camera);

  return () => {
    unbindInput();
    window.removeEventListener("keydown", onKeyDown);
    app.renderer.off("resize", onResize);
  };
}
