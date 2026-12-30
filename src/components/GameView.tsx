"use client";

import {
  useCallback,
  useEffect,
  useReducer,
  useRef,
  useState,
  type ComponentType,
} from "react";
import { createPortal } from "react-dom";
import { serviceSpots } from "@/game/content/scenes";
import { refuse, type Command } from "@/game/core/commands";
import type { Panel } from "@/game/core/snapshot";
import type { PageId } from "@/game/story/story";
import { mountGame } from "@/game/renderer/mount";
import { browserKeeper, goneOn, type Keeper, type Visit } from "@/save/keeper";
import { BinPanel } from "./BinPanel";
import { BookPanel } from "./BookPanel";
import { CarriedItem } from "./CarriedItem";
import { CratePanel } from "./CratePanel";
import { FridgePanel } from "./FridgePanel";
import styles from "./GameView.module.css";
import { GuestPanel } from "./GuestPanel";
import { IslandPanel } from "./IslandPanel";
import { OrderPanel } from "./OrderPanel";
import { PauseScreen, type NightSave } from "./PauseScreen";
import type { Dispatch, PanelProps } from "./panels";
import { isActivation, Prompt } from "./Prompt";
import { ShopNews, useShopNews } from "./ShopNews";
import { idleWords, refusalWords, stoveNote } from "./ShopNews.words";
import { SignPanel } from "./SignPanel";
import { dayAndTime, DoorNews, StatusBar } from "./StatusBar";
import { Journal } from "./story/Journal";
import { NameShop } from "./story/NameShop";
import { StoryPage } from "./story/StoryPage";
import { isUnnamed } from "./story/words";
import { StovePanel } from "./StovePanel";
import { Tickets } from "./Tickets";
import { NO_UI, nextUi } from "./uiState";
import { WorkNote } from "./WorkNote";

/** What is drawn for each open panel. One without an entry draws nothing. */
const PANELS: Partial<Record<Exclude<Panel, "sign">, ComponentType<PanelProps>>> = {
  fridge: FridgePanel,
  orders: OrderPanel,
  crate: CratePanel,
  bin: BinPanel,
  stove: StovePanel,
  book: BookPanel,
  island: IslandPanel,
  guests: GuestPanel,
};

const FIRST_VISIT: Visit = { awayMs: null, problem: null };

/**
 * Hosts the game canvas. React never renders into `.host`, which belongs to
 * Pixi. The status overlay is a sibling that CSS hides once a canvas is there.
 */
export function GameView() {
  const hostRef = useRef<HTMLDivElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState<string | null>(null);
  /** As the renderer last said. It alone decides. */
  const [paused, setPaused] = useState(false);
  /** For the pause screen: how long the player was away, and trouble with the save. */
  const [visit, setVisit] = useState(FIRST_VISIT);
  /** A night is passing, and whether it is to be followed by the pause screen. */
  const [night, setNight] = useState<"continue" | "save" | null>(null);
  const [saved, setSaved] = useState<NightSave | null>(null);
  /** "Start the next morning" was chosen while the player was busy. */
  const morningDue = useRef(false);
  /** The journal, the name an older game is asked for, and the page being read. */
  const [journal, setJournal] = useState(false);
  const [naming, setNaming] = useState(false);
  const [reading, setReading] = useState<PageId | null>(null);
  const [{ ui, takeFocus }, update] = useReducer(nextUi, NO_UI);
  const { news, say } = useShopNews(ui);
  const gameRef = useRef<ReturnType<typeof mountGame> | null>(null);
  const keeperRef = useRef<Keeper | null>(null);
  /** The open sheet's dialog. */
  const [sheet, setSheet] = useState<HTMLDialogElement | null>(null);
  const findSheet = useCallback(
    (node: HTMLElement | null) => setSheet(node?.querySelector("dialog") ?? null),
    [],
  );

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const keeper = browserKeeper();
    const game = mountGame(
      host,
      setError,
      (next) => {
        // The clock stands still on the first page. Held before its first tick.
        if (isUnnamed(next)) game.setPaused(true);
        update({ type: "show", ui: next });
      },
      setPaused,
      keeper,
      setVisit,
    );
    gameRef.current = game;
    keeperRef.current = keeper;
    return () => {
      gameRef.current = null;
      keeperRef.current = null;
      game.dispose();
      update({ type: "reset" });
      setPaused(false);
      setVisit(FIRST_VISIT);
      setNight(null);
      setSaved(null);
      setJournal(false);
      setNaming(false);
      setReading(null);
      morningDue.current = false;
    };
  }, [attempt]);

  const dispatch = useCallback<Dispatch>(
    (command) => gameRef.current?.dispatch(command) ?? refuse("notNow"),
    [],
  );

  const pause = useCallback(() => gameRef.current?.setPaused(true), []);
  const resume = useCallback(() => {
    gameRef.current?.setPaused(false);
    setVisit(goneOn);
    setSaved(null);
  }, []);

  /**
   * Says something of the story, also from behind the pause screen: the game
   * goes on for that one command, with no time for a tick, and is held again.
   */
  const tellStory = (command: Command) => {
    if (paused) gameRef.current?.setPaused(false);
    const reply = dispatch(command);
    if (paused) gameRef.current?.setPaused(true);
    return reply;
  };

  /** The name on the first page: the door opens and the clock starts. */
  const openDoor = (shopName: string) => {
    resume();
    dispatch({ type: "beginStory", shopName });
  };

  const closePage = () => {
    if (reading) tellStory({ type: "readPage", page: reading });
    setReading(null);
  };

  const nextMorning = () => {
    resume();
    // The game refuses while the player is at work, so it is asked again after.
    morningDue.current = !dispatch({ type: "startNextMorning" }).ok;
  };

  useEffect(() => {
    if (!morningDue.current || !ui || ui.work || paused) return;
    morningDue.current = !dispatch({ type: "startNextMorning" }).ok;
  }, [ui, paused, dispatch]);

  const sleep = useCallback(
    (save: boolean) => {
      if (!dispatch({ type: "sleep" }).ok) return;
      setNight(save ? "save" : "continue");
      if (!save) return;
      setSaved("saving");
      // The save that the night has just asked for.
      void gameRef.current!.saved().then((ok) =>
        // Not if the player has gone on meanwhile.
        setSaved((now) => (now === "saving" ? (ok ? "saved" : "failed") : now)),
      );
    },
    [dispatch],
  );

  const dawn = () => {
    if (night === "save") pause();
    setNight(null);
  };

  const activate = useCallback(
    (focused: boolean) => {
      update({ type: "used", focused });
      const reply = dispatch({ type: "interact" });
      // The stove opens its sheet when it cannot heat the tray in hand.
      const why = !reply.ok
        ? refusalWords(reply.reason, ui)
        : ui?.prompt?.label === serviceSpots.stove.label
          ? stoveNote(ui)
          : null;
      if (why) say(why);
    },
    [dispatch, say, ui],
  );

  /** The game, while there is no prompt for E to act on. */
  const idle = ui && !ui.prompt && !ui.panel && !ui.work && !paused ? ui : null;
  useEffect(() => {
    if (!idle) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isActivation(event)) return;
      const why = idleWords(idle, gameRef.current?.siteInReach() ?? null);
      if (why) say(why);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [idle, say]);

  const retry = () => {
    setError(null);
    update({ type: "reset" });
    setAttempt((current) => current + 1);
  };

  const startOver = async () => {
    await keeperRef.current?.startOver();
    retry();
  };

  const firstPage = ui && visit.problem !== "openElsewhere" && isUnnamed(ui);
  const OpenPanel = ui?.panel && ui.panel !== "sign" ? PANELS[ui.panel] : undefined;

  return (
    <main className={styles.root}>
      {/* It opens after any sheet, so it lies on top. First in the page, as Tab
          goes on from where this was: from the end it would leave the page. */}
      {ui && paused && !firstPage && (
        <PauseScreen
          game={ui}
          visit={visit}
          saved={saved}
          onContinue={resume}
          onNextMorning={nextMorning}
          onStartOver={startOver}
          onRetry={retry}
          onBegin={() => setNaming(true)}
          onDecline={() => tellStory({ type: "declineStory" })}
          onJournal={() => setJournal(true)}
        />
      )}
      <div ref={hostRef} className={styles.host} data-testid="game-host" />
      <div className={styles.overlay}>
        <h1 className={styles.title}>BuKi</h1>
        {error === null ? (
          <p role="status">Opening the shop&hellip;</p>
        ) : (
          <>
            <p role="alert">{error}</p>
            <button type="button" className={styles.retry} onClick={retry}>
              Try again
            </button>
          </>
        )}
      </div>
      {/* Stays mounted, so a screen reader hears a prompt as it appears. */}
      <div aria-live="polite">
        {ui?.prompt && (
          <Prompt
            key={ui.prompt.id}
            site={ui.prompt}
            takeFocus={takeFocus}
            onActivate={activate}
          />
        )}
      </div>
      {ui && (
        <div className={styles.corner}>
          <StatusBar game={ui} onPause={pause} />
          <Tickets game={ui} />
          <CarriedItem game={ui} />
          {!sheet && <WorkNote game={ui} />}
          {!sheet && <ShopNews news={news} />}
        </div>
      )}
      {ui && (OpenPanel || ui.panel === "sign") && (
        <div key={ui.panel} ref={findSheet}>
          {OpenPanel ? (
            <OpenPanel game={ui} dispatch={dispatch} />
          ) : (
            <SignPanel game={ui} dispatch={dispatch} onSleep={sleep} onReadPage={setReading} />
          )}
        </div>
      )}
      {firstPage && <NameShop game={ui} problem={visit.problem} onName={openDoor} />}
      {/* In this order, so that each opens on top of the one before. */}
      {ui && journal && (
        <Journal
          game={ui}
          onOpen={setReading}
          onBegin={() => setNaming(true)}
          onClose={() => setJournal(false)}
        />
      )}
      {ui && naming && (
        <NameShop
          game={ui}
          problem={visit.problem}
          onName={(shopName) => {
            tellStory({ type: "beginStory", shopName });
            setNaming(false);
          }}
          onBack={() => setNaming(false)}
        />
      )}
      {ui && reading && <StoryPage page={reading} game={ui} onClose={closePage} />}
      {/* The night, over everything until it is light. */}
      {ui && night && (
        <div className={styles.night} onAnimationEnd={dawn}>
          <p role="status">{dayAndTime(ui)}</p>
        </div>
      )}
      {/* A modal sheet hides the bar from screen readers, so arrivals are said
          inside it. The order sheet says its own. */}
      {ui?.panel && ui.panel !== "orders" && sheet &&
        createPortal(<DoorNews game={ui} />, sheet)}
      {ui?.panel && sheet && createPortal(<ShopNews news={news} onSheet />, sheet)}
      {/* Just above the buttons at the foot of the sheet, moving nothing. */}
      {ui?.panel && sheet &&
        createPortal(<WorkNote game={ui} onSheet />, sheet.querySelector("footer")!)}
    </main>
  );
}
