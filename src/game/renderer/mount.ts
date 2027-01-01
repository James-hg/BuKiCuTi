import type { Application, Container } from "pixi.js";
import type { Keeper, Visit } from "../../save/keeper";
import { guestPlaces, serviceSpots, shop, street } from "../content/scenes";
import { refuse, type Command, type Reply } from "../core/commands";
import { STORY_COMMANDS, type Game } from "../core/game";
import { offerAt } from "../core/offer";
import type { GameSnapshot, GuestView, Panel } from "../core/snapshot";
import type { Actor, ObjectId, Point, Scene, SceneId, Site } from "../types";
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
  zoomWithin,
  type Box,
  type Camera,
} from "./camera";
import type { RejectCue } from "./cue";
import type { DoorFrame, DoorGlow } from "./door";
import type { GuestArt, GuestLook } from "./guest";
import { lightAt, type Light } from "./light";
import { bindInput } from "./input";
import { project } from "./projection";
import type { TableState } from "./shop";
import { transitionShare } from "./transition";

const MAX_RESOLUTION = 2;
/** How much closer the view moves in on a door on the way through it. */
const DOOR_ZOOM = 1.6;
/** CSS px kept clear around what a panel belongs to, while it is open. */
const PANEL_MARGIN_PX = 24;
/** Seconds of play between saves when the player does nothing. */
const SAVE_EVERY = 10;
/** Round a standing guest, head to feet, in projected px from the feet. */
const GUEST_OUTLINE: readonly Point[] = [
  { x: -8, y: -62 }, { x: 8, y: -62 }, { x: 14, y: -44 },
  { x: 13, y: 2 }, { x: -13, y: 2 }, { x: -14, y: -44 },
];
/** What the sheet about a guest keeps clear: those waiting, and whoever asks them. */
const GUESTS_VIEW: Box = boxRound(
  [...guestPlaces.waiting, serviceSpots.guests.approach].flatMap((cell) => {
    const feet = project(cellCenter(cell));
    return GUEST_OUTLINE.map(({ x, y }) => ({ x: feet.x + x, y: feet.y + y }));
  }),
);
const prefersStill = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;
/** Where keys such as Home and E keep their usual text-editing meaning. */
export const FORM_FIELD =
  "input, textarea, select, [contenteditable]:not([contenteditable='false'])";

/**
 * Starts one Pixi application inside `host` and returns its handle immediately.
 * The canvas is attached only once it is ready to show, so an empty host means
 * "still loading or failed". `onUi` gets the new game, and then each change to
 * it: a command's before `dispatch` returns, so what is shown never lags behind
 * a press. `dispatch` refuses everything until the game is ready.
 * No callback runs, and everything is refused, after `dispose`.
 *
 * The game can be paused, by `setPaused` or by the player looking away: see
 * `pauseSwitch`. Paused, nothing moves and `dispatch` refuses, but the picture
 * is still drawn. `onPause` hears each change, at once if the page is hidden.
 *
 * `keeper` gives the game to play and is handed it again and again to save. A game
 * that comes back opens paused, and one open in another tab stays so. `onVisit`
 * hears how the player comes back before `onUi` hears anything, and later on if
 * saving stops or starts to work. The keeper is closed by `dispose`.
 *
 * `siteInReach` is the spot the shopkeeper stands at, even while E does nothing
 * there, so that the screen can say why. `saved` answers for the newest save asked
 * for: false if it could not be written. A game that came back is saved again as
 * soon as it goes on.
 */
export function mountGame(
  host: HTMLElement,
  onError: (message: string) => void,
  onUi: (game: GameSnapshot) => void,
  onPause: (paused: boolean) => void,
  keeper: Keeper,
  onVisit: (visit: Visit) => void,
): {
  dispose(): void;
  dispatch(command: Command): Reply;
  setPaused(paused: boolean): void;
  siteInReach(): ObjectId | null;
  saved(): Promise<boolean>;
} {
  let disposed = false;
  let teardown: (() => void) | null = null;
  let send: ((command: Command) => Reply) | null = null;
  let reach: (() => ObjectId | null) | null = null;
  /** Forgets a press or drag under way, so it cannot act after a pause. */
  let dropGesture = () => {};
  /** Saves the game, once there is one that may be saved. */
  let save = () => {};
  let newestSave = Promise.resolve(false);
  /** Came back from a save and has not gone on yet. */
  let back = false;
  /** Another tab has the game, so this one never runs. */
  let elsewhere = false;
  const pause = pauseSwitch(document, window, (paused) => {
    if (paused) {
      dropGesture();
      save();
    } else if (back) {
      // Written at once, or a reload would ask about the time away again.
      back = false;
      save();
    }
    onPause(paused);
  });

  const release = () => {
    pause.close();
    save = () => {};
    keeper.close();
    send = null;
    reach = null;
    const run = teardown;
    teardown = null;
    run?.();
  };

  const start = async () => {
    const opening = keeper.open();
    // All load on demand so Pixi stays out of server rendering.
    const [pixi, streetArt, shopArt, actorArt, doorArt, kitchen, spotArt, cues, guestArt] =
      await Promise.all([
        import("pixi.js"),
        import("./street"),
        import("./shop"),
        import("./actor"),
        import("./door"),
        import("./kitchen"),
        import("./spots"),
        import("./cue"),
        import("./guest"),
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
    let stopGame = () => {};
    teardown = () => {
      observer.disconnect();
      detachCamera();
      stopGame();
      app.destroy({ removeView: true }, { children: true });
    };
    // Unmounted while init was pending: an Application is only safe to destroy now.
    if (disposed) return release();

    const { loadArt, addBackdrop, setLight } = await import("./art");
    await loadArt();
    const { game, ...visit } = await opening;
    // Disposed while the sprites loaded: release() has already run.
    if (disposed) return;

    elsewhere = visit.problem === "openElsewhere";
    onVisit(visit);
    // Not saved by this pause: until they go on, the last save tells how long
    // they were away.
    if (visit.awayMs !== null || elsewhere || visit.problem === "unreadable") pause.set(true);
    back = visit.awayMs !== null && !elsewhere;
    /** Seconds played since the last save. */
    let unsaved = 0;
    let canSave = visit.problem !== "unavailable";
    save = () => {
      unsaved = 0;
      newestSave = keeper.keep(game);
      void newestSave.then((kept) => {
        if (disposed || kept === canSave) return;
        canSave = kept;
        onVisit({ awayMs: null, problem: kept ? null : "unavailable" });
      });
    };

    const paintSky = addBackdrop(app);
    /** The light of the minute last shown, out of doors and in the shop. */
    let lights: Record<SceneId, Light> = { street: lightAt(0), shop: lightAt(0, true) };
    let litMinute: number | null = null;
    const crateGlow = spotArt.createCrateGlow();
    /** The guests as the last snapshot had them, and a picture for each. */
    let here: GameSnapshot["guests"] = [];
    const pictures = new Map<string, GuestArt>();
    /** Whether a tap landed on a guest in line, or else on one at the table. */
    const isOnGuest = (px: Point, waiting: boolean) =>
      here.some((guest) => {
        if ((guest.place !== null) !== waiting) return false;
        const feet = project(guestStands(guest).at);
        return guestArt.isGuestHit({ x: px.x - feet.x, y: px.y - feet.y });
      });
    // The shop changes with the snapshot that tells of it, seen or not.
    const publish = publisher(game, (snapshot) => {
      showLight(snapshot.now);
      showBoxes();
      showService(snapshot);
      lightSpots();
      onUi(snapshot);
    });
    const shopkeeper = actorArt.drawActor();
    /** The furniture that is a site, unlike the doors and the fridge. */
    const isPiece = (id: ObjectId): id is keyof typeof spotArt.SPOT_ART =>
      id in spotArt.SPOT_ART;

    /** Puts a scene's art on the stage, with its sites and its own cross. */
    const makeView = (
      scene: Scene,
      world: Container,
      frames: Partial<Record<ObjectId, DoorFrame>> = {},
    ): View => {
      const spots = scene.sites.map((site): Spot => {
        const frame = frames[site.id];
        const piece = isPiece(site.id) ? spotArt.SPOT_ART[site.id] : null;
        const glow =
          site.id === "crate"
            ? crateGlow
            : piece
              ? doorArt.createGlow(piece.outline)
              : site.id === "guests"
                ? // Moved to the guest it goes round.
                  doorArt.createGlow(GUEST_OUTLINE)
                : doorArt.createDoorGlow(site.cell, frame);
        const isHit = (px: Point) => {
          // Only what is showing takes the tap.
          if (site.id === "crate" && crateHasBoxes(game)) return spotArt.FULL_CRATE.isHit(px);
          // A guest at the table is a tap on the table.
          if (site.id === "table" && isOnGuest(px, false)) return true;
          if (piece) return piece.isHit(px);
          if (site.id === "guests") return isOnGuest(px, true);
          return site.id === "fridge"
            ? doorArt.isFridgeHit(site.cell, px)
            : doorArt.isDoorHit(site.cell, px, frame);
        };
        streetArt.addToStreet(world, glow.art);
        return { site, frame, isHit, glow };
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
    const showBoxes = () => {
      const full = crateHasBoxes(game);
      shopArt.setCrateFull(views.shop.world, full);
      crateGlow.setFull(full);
    };
    const guestGlow = views.shop.spots.find(({ site }) => site.id === "guests")!.glow;
    /** One picture for each guest who is here, where they now are. */
    const showGuests = (guests: GameSnapshot["guests"]) => {
      here = guests;
      for (const [id, art] of pictures) {
        if (guests.some((guest) => guest.id === id)) continue;
        art.destroy({ children: true });
        pictures.delete(id);
      }
      for (const guest of guests) {
        let art = pictures.get(guest.id);
        if (!art) {
          art = guestArt.drawGuest(guest.look as GuestLook);
          art.label = guest.id;
          streetArt.addToStreet(views.shop.world, art);
          setLight(art, lights.shop);
          pictures.set(guest.id, art);
        }
        const { at, seated } = guestStands(guest);
        art.setSeated(seated);
        actorArt.placeActor(art, at);
      }
      // The outline goes round whoever E would ask.
      const next = guests.find(({ state }) => state === "atDoor");
      if (!next) return;
      const feet = project(guestStands(next).at);
      guestGlow.art.position.set(feet.x, feet.y);
      guestGlow.art.zIndex = feet.y + 1;
    };
    const showService = (snapshot: GameSnapshot) => {
      const { guests, island, stove, shop: { phase } } = snapshot;
      showGuests(guests);
      shopArt.setTable(views.shop.world, tableState(snapshot));
      shopArt.setSignOpen(views.shop.world, phase === "open");
      shopArt.setTrays(views.shop.world, island.trays.length > 0);
      shopArt.setStove(views.shop.world, {
        broth: stove.servings > 0 || stove.brothReadyAt !== null,
        // As many as there are burners.
        pots: stove.pots.length as 0 | 1 | 2,
      });
    };
    const current = () => views[game.shopkeeper.scene.id];
    /** Lights both rooms for this minute, seen or not, and the sky behind them. */
    const showLight = (now: number) => {
      if (now === litMinute) return;
      litMinute = now;
      lights = { street: lightAt(now), shop: lightAt(now, true) };
      for (const view of Object.values(views)) setLight(view.world, lights[view.scene.id]);
      // Easy to find after dark: the shop's lamps are on them out of doors too.
      setLight(shopkeeper, lights.shop);
      paintSky(lights.street.sky);
    };
    /** The site the shopkeeper stands at, with its frame and glow. */
    const spotInReach = () => {
      const { site } = game.shopkeeper;
      return current().spots.find((spot) => spot.site === site);
    };
    /** Passing through a door or looking at a panel: walking waits. */
    const busy = () => game.destination !== null || game.panel !== null;
    const showScene = () => {
      for (const view of Object.values(views)) {
        view.world.visible = view === current();
      }
      streetArt.addToStreet(current().world, shopkeeper);
    };
    showScene();

    /** Lights the spot in reach, while there is something to do there. */
    const lightSpots = () => {
      const lit = game.panel ? null : offerAt(game)?.prompt.id;
      for (const { site, glow } of current().spots) glow.setReady(site.id === lit);
    };
    /** Draws the shopkeeper where they are now. */
    const showActor = () => {
      const { scene, world } = current();
      const { actor } = game.shopkeeper;
      actorArt.placeActor(shopkeeper, actor.position);
      if (scene.id === "street") {
        streetArt.revealBehindRestaurant(world, shopkeeper, actorArt.ACTOR_BODY);
      }
    };
    /** Draws what a command or a door has changed, and tells React at once. */
    const redraw = () => {
      showActor();
      publish();
    };

    /** The view's own move, while one is under way. */
    let move: Move | null = null;

    const rig = attachCamera(
      app,
      current,
      () => pause.paused() || busy() || move !== null,
      (camera) => resettle(camera),
      (point) => {
        if (pause.paused() || busy()) return;
        const { spots, cue, world } = current();
        const px = project(point);
        // Sites stand upright, so test their painted shapes before the ground.
        const spot = spots.find((candidate) => candidate.isHit(px));
        const command: Command = spot
          ? { type: "approach", id: spot.site.id }
          : { type: "walk", goal: toCell(point) };
        // Show a new order at once, so the prompt goes before the first step.
        if (game.dispatch(command).ok) redraw();
        // The clicked spot, not the cell: a roof click picks ground behind it.
        else cue.show(px, world.scale.x);
      },
    );
    detachCamera = rig.detach;
    dropGesture = rig.dropGesture;

    /** The street view left behind, to come back to. */
    let outdoors: Camera | null = null;

    const arrive = () => {
      if (!game.dispatch({ type: "arrive" }).ok) return;
      showScene();
      const { scene } = game.shopkeeper;
      // The street returns as it was left, held to the window as it is now.
      rig.show(
        scene.id === "street" && outdoors
          ? clampCamera(outdoors, scene, app.screen)
          : fit(scene, app.screen),
      );
      // A press or drag begun in the other room must not act in this one.
      rig.dropGesture();
      redraw();
      save();
    };

    const leave = () => {
      const { scene } = current();
      const { site, frame, glow } = spotInReach()!;
      const from = rig.camera();
      if (scene.id === "street") outdoors = from;
      glow.flash();
      redraw(); // takes the prompt down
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

    /** What a panel's spot needs kept clear of its sheet. Null leaves the view. */
    const panelBox = (panel: Panel | null): Box | null => {
      if (!panel) return null;
      if (panel === "fridge") return doorArt.FRIDGE_VIEW;
      if (panel === "guests") return GUESTS_VIEW;
      return isPiece(panel) ? spotArt.SPOT_ART[panel].view : null;
    };

    /** The view from before a panel moved it, until it is back in place. */
    let beforePanel: Camera | null = null;

    /**
     * Where the view belongs while such a panel is open, or on the way back from
     * it. Null at any other time.
     */
    const panelView = (): Camera | null => {
      if (!beforePanel) return null;
      const view = app.screen;
      const home = clampCamera(beforePanel, current().scene, view);
      const box = panelBox(game.panel);
      if (!box) return home;
      const clear = inset(besidePanel(view), PANEL_MARGIN_PX);
      return reveal(home, box, clear, view);
    };

    /** The view for a window that has just changed size. */
    const resettle = (camera: Camera): Camera => {
      const goal = panelView();
      if (!goal) return clampCamera(camera, current().scene, app.screen);
      if (!move) return goal;
      move = { ...move, to: goal };
      return camera;
    };

    /** Takes the view to `panelView`, at once with reduced motion. */
    const followPanel = () => {
      const done = () => {
        if (!game.panel) beforePanel = null;
      };
      const to = panelView()!;
      if (prefersStill()) {
        move = null;
        rig.show(to);
        done();
      } else move = { from: rig.camera(), to, elapsed: 0, done };
    };

    /** The fridge's doors stand as the game has them. */
    const showDoors = () =>
      shopArt.setFridgeOpen(views.shop.world, game.kitchen.fridge.doorOpen);

    const openPanel = () => {
      showDoors();
      // Opened again on the way back: the first view is still the one to keep.
      if (panelBox(game.panel)) beforePanel ??= rig.camera();
      spotInReach()!.glow.flash();
      // A press begun before the panel must not act after it.
      rig.dropGesture();
      redraw();
      if (beforePanel) followPanel();
    };

    const closePanel = () => {
      showDoors();
      redraw();
      if (beforePanel) followPanel();
    };

    app.canvas.style.display = "block";
    host.appendChild(app.canvas);
    observer.observe(host);

    reach = () => game.shopkeeper.site?.id ?? null;
    send = (command) => {
      // `arrive` is this renderer's own, sent when the move through a door ends.
      if (command.type === "arrive") return refuse("notNow");
      // The story is also told from behind the pause screen, and the pause holds
      // throughout. Not in a tab that does not have the game.
      if (pause.paused() && (elsewhere || !STORY_COMMANDS.includes(command.type))) {
        return refuse("notNow");
      }
      const wasOpen = game.panel !== null;
      const reply = game.dispatch(command);
      if (!reply.ok) return reply;
      // By what became of the panel: the night shuts one too, and E at a spot
      // may open nothing at all.
      if (wasOpen !== (game.panel !== null)) (wasOpen ? closePanel : openPanel)();
      else if (game.destination) leave();
      else redraw();
      if (command.type !== "walk" && command.type !== "approach") save();
      return reply;
    };
    const onFrame = (seconds: number) => {
      unsaved += seconds;
      if (unsaved >= SAVE_EVERY) save();
      shopArt.tickShop(views.shop.world, seconds);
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
    stopGame = runGame(app, game, pause.paused, onFrame, showActor, publish);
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
      return send?.(command) ?? refuse("notNow");
    },
    setPaused(paused) {
      if (paused || !elsewhere) pause.set(paused);
    },
    siteInReach() {
      return reach?.() ?? null;
    },
    saved() {
      return newestSave;
    },
  };
}

/**
 * Holds whether the game is paused. It pauses when `page` is hidden or `view`
 * loses focus, at once if the page is hidden already, and only `set(false)`
 * lets it go. `onChange` hears each real change, and nothing after `close`.
 */
export function pauseSwitch(
  page: Pick<Document, "hidden" | "addEventListener" | "removeEventListener">,
  view: Pick<Window, "addEventListener" | "removeEventListener">,
  onChange: (paused: boolean) => void,
): Readonly<{ paused(): boolean; set(paused: boolean): void; close(): void }> {
  let paused = false;
  let closed = false;
  const set = (next: boolean) => {
    if (closed || next === paused) return;
    paused = next;
    onChange(paused);
  };
  const away = () => set(true);
  const onVisibility = () => {
    if (page.hidden) away();
  };
  page.addEventListener("visibilitychange", onVisibility);
  view.addEventListener("blur", away);
  onVisibility();

  return {
    paused: () => paused,
    set,
    close() {
      closed = true;
      page.removeEventListener("visibilitychange", onVisibility);
      view.removeEventListener("blur", away);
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

/** A site, how it is tapped and how it lights up. */
type Spot = Readonly<{
  site: Site;
  /** A door's painted front, when not in the wall as the street's door is. */
  frame: DoorFrame | undefined;
  /** Whether a tap, in projected px, landed on its paint. */
  isHit(px: Point): boolean;
  glow: DoorGlow;
}>;

/** `box` drawn in by `by` px on every side. */
const inset = ({ left, top, right, bottom }: Box, by: number): Box => ({
  left: left + by,
  top: top + by,
  right: right - by,
  bottom: bottom - by,
});

/**
 * The world point a guest's feet are on, and whether they sit: in line by the
 * door, beside their stool on the way to it, or on it.
 */
export function guestStands({ place, state }: GuestView): Readonly<{ at: Point; seated: boolean }> {
  if (place !== null) {
    // No more than these can wait.
    const last = guestPlaces.waiting.length - 1;
    return { at: cellCenter(guestPlaces.waiting[Math.min(place, last)]), seated: false };
  }
  if (state === "sittingDown") return { at: cellCenter(guestPlaces.besideSeat), seated: false };
  return { at: guestPlaces.seat, seated: true };
}

/** The food is on the table from the moment it is served until it is cleared. */
export function tableState({ guests, tableDirty }: GameSnapshot): TableState {
  if (tableDirty) return "dirty";
  return guests.some(({ state }) => state === "eating" || state === "done") ? "laid" : "bare";
}

/** The smallest box round some points. */
function boxRound(points: readonly Point[]): Box {
  const xs = points.map(({ x }) => x);
  const ys = points.map(({ y }) => y);
  return {
    left: Math.min(...xs),
    top: Math.min(...ys),
    right: Math.max(...xs),
    bottom: Math.max(...ys),
  };
}

/** Boxes stand by the door while an order waits there or the crate holds food. */
export function crateHasBoxes({ kitchen, orderBook, clock }: Game): boolean {
  return kitchen.crate.grams > 0 || orderBook.waiting(clock.now).length > 0;
}

/** Each call passes on a snapshot, if the game has changed since the last one. */
export function publisher(
  game: Pick<Game, "changes" | "snapshot">,
  onUi: (game: GameSnapshot) => void,
): () => void {
  let passed: number | null = null;
  return () => {
    if (game.changes === passed) return;
    passed = game.changes;
    onUi(game.snapshot());
  };
}

/**
 * Runs `game` on Pixi's ticker, its only clock. `onFrame` gets every frame's
 * seconds, `draw` runs on each new actor and `publish` once a frame. A hidden
 * page stops time, and so does `paused`. Returns the disposer.
 */
function runGame(
  app: Application,
  game: Game,
  paused: () => boolean,
  onFrame: (seconds: number) => void,
  draw: () => void,
  publish: () => void,
): () => void {
  let drawn: Readonly<Actor> | null = null;
  const show = () => {
    if (game.shopkeeper.actor !== drawn) {
      drawn = game.shopkeeper.actor;
      draw();
    }
    publish();
  };
  show();

  const step = () => {
    // Skipped, not saved up. Pixi still draws, so a resize shows.
    if (paused()) return;
    // Pixi holds a frame to 0.1 s at most, so a stall slows the game down.
    const seconds = app.ticker.deltaMS / 1000;
    game.tick(seconds);
    onFrame(seconds);
    show();
  };

  // Restarting the ticker times from now, so the hidden gap never passes.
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
