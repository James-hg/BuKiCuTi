import type { Application, Container } from "pixi.js";
import { shop, street } from "../content/scenes";
import {
  createSession,
  transitionTarget,
  type Command,
  type Session,
} from "../core/session";
import type { Actor, Point, Scene, SceneId, Site, UiSnapshot } from "../types";
import { toCell } from "../world/grid";
import { nearbySite } from "../world/interaction";
import {
  clampCamera,
  fit,
  glide,
  panBy,
  toScreen,
  toWorld,
  zoomWithin,
  type Camera,
} from "./camera";
import type { RejectCue } from "./cue";
import type { DoorFrame, DoorGlow } from "./door";
import { bindInput } from "./input";
import { project } from "./projection";
import { transitionShare } from "./transition";

const PINE = 0x163c34;
const MAX_RESOLUTION = 2;
/** How much closer the view moves in on a door on the way through it. */
const DOOR_ZOOM = 1.6;
const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";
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
    const [pixi, streetArt, shopArt, actorArt, doorArt, kitchen, cues] =
      await Promise.all([
        import("pixi.js"),
        import("./street"),
        import("./shop"),
        import("./actor"),
        import("./door"),
        import("./kitchen"),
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
    const shopkeeper = actorArt.drawActor();

    /** Puts a scene's art on the stage, with its way out and its own cross. */
    const makeView = (
      scene: Scene,
      world: Container,
      frame?: DoorFrame,
    ): View => {
      const door = scene.sites.find(({ id }) => transitionTarget(scene.id, id))!;
      const glow = doorArt.createDoorGlow(door.cell, frame);
      streetArt.addToStreet(world, glow.art);
      // Added after the terrain and props, so it draws over them and pans along.
      const cue = cues.createRejectCue();
      world.addChild(cue.art);
      app.stage.addChild(world);
      return { scene, world, door, frame, glow, cue };
    };
    // Both are drawn once, now. Only the shopkeeper's one is ever visible.
    const views: Record<SceneId, View> = {
      street: makeView(street, streetArt.drawStreet(street)),
      shop: makeView(shop, shopArt.drawShop(shop), kitchen.EXIT_FRAME),
    };
    const current = () => views[session.scene.id];
    const showScene = () => {
      for (const view of Object.values(views)) {
        view.world.visible = view === current();
      }
      streetArt.addToStreet(current().world, shopkeeper);
    };
    showScene();

    const publish = whenChanged(onUi);
    const showActor = (actor: Readonly<Actor>) => {
      const { scene, world, door, glow } = current();
      actorArt.placeActor(shopkeeper, actor.position);
      if (scene.id === "street") {
        streetArt.revealBehindRestaurant(world, shopkeeper, actorArt.ACTOR_BODY);
      }
      const site = nearbySite(scene, actor);
      glow.setReady(site?.id === door.id);
      // Nothing is offered on the way through, or by the fridge until it opens.
      const offered =
        site && !session.destination && transitionTarget(scene.id, site.id);
      publish({ scene: scene.id, prompt: offered ? site : null });
    };

    const rig = attachCamera(
      app,
      current,
      () => session.destination !== null,
      (point) => {
        const { door, frame, cue, world } = current();
        const px = project(point);
        // The door stands upright, so test its painted front before the ground.
        const command: Command = doorArt.isDoorHit(door.cell, px, frame)
          ? { type: "approach", id: door.id }
          : { type: "walk", goal: toCell(point) };
        // Show a new order at once, so the prompt goes before the first step.
        if (session.dispatch(command)) showActor(session.actor);
        // The clicked spot, not the cell: a roof click picks ground behind it.
        else cue.show(px, world.scale.x);
      },
    );
    detachCamera = rig.detach;

    /** The move in on a door, while one is under way. */
    let move: { from: Camera; to: Camera; elapsed: number } | null = null;
    /** The street view left behind, to come back to. */
    let outdoors: Camera | null = null;

    const arrive = () => {
      move = null;
      if (!session.dispatch({ type: "arrive" })) return;
      showScene();
      const { scene } = session;
      // The street returns as it was left, held to the window as it is now.
      rig.show(
        scene.id === "street" && outdoors
          ? clampCamera(outdoors, scene, app.screen)
          : fit(scene, app.screen),
      );
      // A press or drag begun in the other room must not act in this one.
      rig.dropGesture();
      showActor(session.actor);
    };

    const leave = () => {
      const { scene, door, frame, glow } = current();
      const from = rig.camera();
      if (scene.id === "street") outdoors = from;
      glow.flash();
      showActor(session.actor); // takes the prompt down
      // Reduced motion holds the view still for the same moment, then cuts. The
      // pause keeps a double press from going in and straight back out.
      const still = window.matchMedia(REDUCED_MOTION).matches;
      const to = still ? from : clampCamera(
        {
          centerPx: doorArt.doorMiddle(door.cell, frame),
          zoom: from.zoom * DOOR_ZOOM,
        },
        scene,
        app.screen,
      );
      move = { from, to, elapsed: 0 };
    };

    app.canvas.style.display = "block";
    host.appendChild(app.canvas);
    observer.observe(host);

    send = (command) => {
      // `arrive` is this renderer's own, sent when the move through a door ends.
      if (command.type === "arrive" || !session.dispatch(command)) return;
      if (command.type === "interact") leave();
      else showActor(session.actor);
    };
    const onFrame = (seconds: number) => {
      for (const { cue, glow } of Object.values(views)) {
        cue.tick(seconds);
        glow.tick(seconds);
      }
      if (!move) return;
      move.elapsed += seconds;
      const share = transitionShare(move.elapsed);
      rig.show(glide(move.from, move.to, share));
      if (share === 1) arrive();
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

/** One scene's art and the things in it that move or light up. */
type View = Readonly<{
  scene: Scene;
  world: Container;
  /** The way through to the other scene. */
  door: Site;
  /** Where its door is painted, when not in the wall as the street's is. */
  frame: DoorFrame | undefined;
  glow: DoorGlow;
  cue: RejectCue;
}>;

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
 * Shows the current scene through a camera that follows drags, the wheel and
 * Home, all of which wait while `locked`. Taps are picked through the same
 * transform that draws.
 */
function attachCamera(
  app: Application,
  current: () => Readonly<{ scene: Scene; world: Container }>,
  locked: () => boolean,
  onPoint: (world: Point) => void,
) {
  let camera = fit(current().scene, app.screen);

  const show = (next: Camera) => {
    camera = next;
    // World art is drawn in projected px, whose origin is world (0,0).
    const origin = toScreen({ x: 0, y: 0 }, camera, app.screen);
    const { world } = current();
    world.position.set(origin.x, origin.y);
    world.scale.set(camera.zoom);
  };

  const onResize = () =>
    show(clampCamera(camera, current().scene, app.screen));

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Home") return;
    // Leave browser shortcuts and text editing alone.
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const { target } = event;
    if (target instanceof Element && target.closest(FORM_FIELD)) return;
    event.preventDefault();
    if (!locked()) show(fit(current().scene, app.screen));
  };

  const bind = () =>
    bindInput(
      app.canvas,
      (px) => {
        if (!locked()) onPoint(toWorld(px, camera, app.screen));
      },
      (delta) => {
        if (locked()) return;
        show(clampCamera(panBy(camera, delta), current().scene, app.screen));
      },
      (px, factor) => {
        if (locked()) return;
        show(zoomWithin(camera, px, factor, current().scene, app.screen));
      },
    );
  let unbind = bind();
  app.renderer.on("resize", onResize);
  window.addEventListener("keydown", onKeyDown);
  show(camera);

  return {
    camera: () => camera,
    show,
    /** Forgets any press or drag under way. */
    dropGesture() {
      unbind();
      unbind = bind();
    },
    detach() {
      unbind();
      window.removeEventListener("keydown", onKeyDown);
      app.renderer.off("resize", onResize);
    },
  };
}
