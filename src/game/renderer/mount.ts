import type { Application, Container } from "pixi.js";
import { shop, street } from "../content/scenes";
import {
  createSession,
  type Command,
  type Session,
} from "../core/session";
import type {
  Actor,
  ObjectId,
  Point,
  Scene,
  SceneId,
  Site,
  UiSnapshot,
} from "../types";
import { toCell } from "../world/grid";
import { nearbySite } from "../world/interaction";
import {
  besidePanel,
  clampCamera,
  fit,
  glide,
  panBy,
  reveal,
  toScreen,
  toWorld,
  zoomWithin,
  type Box,
  type Camera,
} from "./camera";
import type { RejectCue } from "./cue";
import type { DoorFrame, DoorGlow } from "./door";
import { bindInput } from "./input";
import { project } from "./projection";
import { transitionShare } from "./transition";

const MAX_RESOLUTION = 2;
/** How much closer the view moves in on a door on the way through it. */
const DOOR_ZOOM = 1.6;
/** CSS px kept clear around the fridge while its panel is open. */
const FRIDGE_MARGIN_PX = 24;
const prefersStill = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;
/** Where keys such as Home and E keep their usual text-editing meaning. */
export const FORM_FIELD =
  "input, textarea, select, [contenteditable]:not([contenteditable='false'])";

/**
 * Starts one Pixi application inside `host` and returns its handle immediately.
 * The canvas is attached only once it is ready to show, so an empty host means
 * "still loading or failed". `onUi` gets each new scene or prompt, the fridge
 * opening or closing, and any change to what is on its shelves or in hand.
 * `dispatch` does nothing until the game is ready.
 * Neither callback runs, and nothing can be dispatched, after `dispose`.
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
      background: 0xd8b88f,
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

    const { loadArt, addBackdrop } = await import("./art");
    await loadArt();
    // Disposed while the sprites loaded: release() has already run.
    if (disposed) return;

    addBackdrop(app);
    const session = createSession();
    const shopkeeper = actorArt.drawActor();

    /** Puts a scene's art on the stage, with its sites and its own cross. */
    const makeView = (
      scene: Scene,
      world: Container,
      frames: Partial<Record<ObjectId, DoorFrame>> = {},
    ): View => {
      const spots = scene.sites.map((site): Spot => {
        const frame = frames[site.id];
        const glow = doorArt.createDoorGlow(site.cell, frame);
        streetArt.addToStreet(world, glow.art);
        return { site, frame, glow };
      });
      // Added after the terrain and props, so it draws over them and pans along.
      const cue = cues.createRejectCue();
      world.addChild(cue.art);
      app.stage.addChild(world);
      return { scene, world, spots, cue };
    };
    // Both are drawn once, now. Only the shopkeeper's one is ever visible.
    const views: Record<SceneId, View> = {
      street: makeView(street, streetArt.drawStreet(street)),
      shop: makeView(shop, shopArt.drawShop(shop), {
        exit: kitchen.EXIT_FRAME,
        fridge: doorArt.FRIDGE_FRAME,
      }),
    };
    const current = () => views[session.scene.id];
    /** The site the shopkeeper stands at, with its frame and glow. */
    const spotInReach = () => {
      const { scene, spots } = current();
      const site = nearbySite(scene, session.actor);
      return spots.find((spot) => spot.site === site);
    };
    const isHit = ({ site, frame }: Spot, px: Point) =>
      site.id === "fridge"
        ? doorArt.isFridgeHit(site.cell, px)
        : doorArt.isDoorHit(site.cell, px, frame);
    /** Passing through a door or looking in the fridge: the world waits. */
    const busy = () => session.destination !== null || session.fridge !== null;
    const showScene = () => {
      for (const view of Object.values(views)) {
        view.world.visible = view === current();
      }
      streetArt.addToStreet(current().world, shopkeeper);
    };
    showScene();

    const publish = whenChanged(onUi);
    const showActor = (actor: Readonly<Actor>) => {
      const { scene, world, spots } = current();
      actorArt.placeActor(shopkeeper, actor.position);
      if (scene.id === "street") {
        streetArt.revealBehindRestaurant(world, shopkeeper, actorArt.ACTOR_BODY);
      }
      const site = nearbySite(scene, actor);
      const { fridge, carried } = session;
      for (const spot of spots) {
        spot.glow.setReady(spot.site === site && !fridge);
      }
      // Nothing is offered on the way through, or while the fridge is open.
      publish({
        scene: scene.id,
        prompt: busy() ? null : site,
        fridge,
        carried,
      });
    };

    /** The view's own move, while one is under way. */
    let move: Move | null = null;

    const rig = attachCamera(
      app,
      current,
      () => busy() || move !== null,
      (camera) => resettle(camera),
      (point) => {
        if (busy()) return;
        const { spots, cue, world } = current();
        const px = project(point);
        // Sites stand upright, so test their painted shapes before the ground.
        const spot = spots.find((candidate) => isHit(candidate, px));
        const command: Command = spot
          ? { type: "approach", id: spot.site.id }
          : { type: "walk", goal: toCell(point) };
        // Show a new order at once, so the prompt goes before the first step.
        if (session.dispatch(command)) showActor(session.actor);
        // The clicked spot, not the cell: a roof click picks ground behind it.
        else cue.show(px, world.scale.x);
      },
    );
    detachCamera = rig.detach;

    /** The street view left behind, to come back to. */
    let outdoors: Camera | null = null;

    const arrive = () => {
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
      const { scene } = current();
      const { site, frame, glow } = spotInReach()!;
      const from = rig.camera();
      if (scene.id === "street") outdoors = from;
      glow.flash();
      showActor(session.actor); // takes the prompt down
      // Reduced motion holds the view still for the same moment, then cuts. The
      // pause keeps a double press from going in and straight back out.
      const to = prefersStill() ? from : clampCamera(
        {
          centerPx: doorArt.doorMiddle(site.cell, frame),
          zoom: from.zoom * DOOR_ZOOM,
        },
        scene,
        app.screen,
      );
      move = { from, to, elapsed: 0, done: arrive };
    };

    /** The view from before the fridge opened, until it is back in place. */
    let beforeFridge: Camera | null = null;

    /**
     * Where the view belongs while the fridge is open, or on the way back from
     * it. Null at any other time.
     */
    const fridgeView = (): Camera | null => {
      if (!beforeFridge) return null;
      const view = app.screen;
      const home = clampCamera(beforeFridge, current().scene, view);
      if (!session.fridge) return home;
      const clear = inset(besidePanel(view), FRIDGE_MARGIN_PX);
      return reveal(home, doorArt.FRIDGE_VIEW, clear, view);
    };

    /** The view for a window that has just changed size. */
    const resettle = (camera: Camera): Camera => {
      const goal = fridgeView();
      if (!goal) return clampCamera(camera, current().scene, app.screen);
      if (!move) return goal;
      move = { ...move, to: goal };
      return camera;
    };

    /** Takes the view to `fridgeView`, at once with reduced motion. */
    const followFridge = () => {
      const done = () => {
        if (!session.fridge) beforeFridge = null;
      };
      const to = fridgeView()!;
      if (prefersStill()) {
        move = null;
        rig.show(to);
        done();
      } else move = { from: rig.camera(), to, elapsed: 0, done };
    };

    const openFridge = () => {
      shopArt.setFridgeOpen(views.shop.world, true);
      // Opened again on the way back: the first view is still the one to keep.
      beforeFridge ??= rig.camera();
      spotInReach()!.glow.flash();
      // A press begun before the panel must not act after it.
      rig.dropGesture();
      showActor(session.actor);
      followFridge();
    };

    const closeFridge = () => {
      shopArt.setFridgeOpen(views.shop.world, false);
      showActor(session.actor);
      followFridge();
    };

    app.canvas.style.display = "block";
    host.appendChild(app.canvas);
    observer.observe(host);

    send = (command) => {
      // `arrive` is this renderer's own, sent when the move through a door ends.
      if (command.type === "arrive" || !session.dispatch(command)) return;
      if (command.type === "closeFridge") closeFridge();
      else if (command.type === "interact" && session.fridge) openFridge();
      else if (command.type === "interact") leave();
      else showActor(session.actor);
    };
    const onFrame = (seconds: number) => {
      for (const { cue, spots } of Object.values(views)) {
        cue.tick(seconds);
        for (const { glow } of spots) glow.tick(seconds);
      }
      if (!move) return;
      move = { ...move, elapsed: move.elapsed + seconds };
      const share = transitionShare(move.elapsed);
      rig.show(glide(move.from, move.to, share));
      if (share < 1) return;
      const { done } = move;
      move = null;
      done();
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
  spots: readonly Spot[];
  cue: RejectCue;
}>;

/** The view on its way somewhere, and what happens once there. */
type Move = Readonly<{
  from: Camera;
  to: Camera;
  elapsed: number;
  done: () => void;
}>;

/** A site and how it lights up. */
type Spot = Readonly<{
  site: Site;
  /** Where its front is painted, when not in the wall as the street's door is. */
  frame: DoorFrame | undefined;
  glow: DoorGlow;
}>;

/** `box` drawn in by `by` px on every side. */
const inset = ({ left, top, right, bottom }: Box, by: number): Box => ({
  left: left + by,
  top: top + by,
  right: right - by,
  bottom: bottom - by,
});

/** Passes on only the snapshots that differ from the last in some field. */
export function whenChanged(
  onUi: (state: UiSnapshot) => void,
): (state: UiSnapshot) => void {
  let sent: UiSnapshot | null = null;
  return (state) => {
    if (
      sent?.scene === state.scene &&
      sent.prompt === state.prompt &&
      sent.fridge === state.fridge &&
      sent.carried === state.carried
    )
      return;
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
 * transform that draws, and always passed on. `resettle` gives the view to show
 * after the window changes size.
 */
function attachCamera(
  app: Application,
  current: () => Readonly<{ scene: Scene; world: Container }>,
  locked: () => boolean,
  resettle: (camera: Camera) => Camera,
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

  const onResize = () => show(resettle(camera));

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
      (px) => onPoint(toWorld(px, camera, app.screen)),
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
