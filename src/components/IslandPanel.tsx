"use client";

import { useId, useRef } from "react";
import { foods } from "../game/content/foods";
import { menu, potIds, type Need } from "../game/content/menu";
import { TEA } from "../game/content/story";
import { missingFood } from "../game/kitchen/storage";
import { cannotTake, carrying } from "./CarriedItem";
import { yuan, weight } from "./format";
import { ignoreHeldEnter } from "./keys";
import type { PanelProps } from "./panels";
import { Sheet } from "./Sheet";
import { StorageList, useListMemory } from "./StorageList";
import { TrayList } from "./TrayList";
import styles from "./IslandPanel.module.css";

const listed = (needs: readonly Need[], more = "") =>
  needs
    .map(({ foodId, grams }) => `${weight(grams)} ${more}${foods[foodId].name.toLowerCase()}`)
    .join(", ");

/** What a tray is short of, in words. */
const shortText = (short: readonly Need[]) => `Needs ${listed(short, "more ")}`;

/** Why no pot of tea can be made, when the lunch and the choice allow one. */
function noTeaWhy({ tea, cashCents }: PanelProps["game"]): string | null {
  if (tea.mayMake) return null;
  return cashCents < TEA.costCents ? `You need ${yuan(TEA.costCents)}.` : "Put down what you carry.";
}

/** The pot of tea for those who wait: made here, and put away here. */
function TeaPot({ game, dispatch }: PanelProps) {
  const id = useId();
  const { tea, work, shop, story } = game;
  const offered = story.welcome === "tea" && (shop.phase === "open" || shop.phase === "closing");
  if (!offered && !tea.cups) return null;
  const why = tea.cups ? null : noTeaWhy(game);
  const note = tea.cups ? "No money back for what is left." : why;
  return (
    <div className={styles.pot}>
      <p className={styles.name}>
        Tea for the line
        <span className={styles.price}>{yuan(TEA.costCents)}</span>
      </p>
      <p className={styles.needs}>{`${TEA.cups} cups. Each buys a guest ${TEA.patience} more min.`}</p>
      {/* One button for both, so that focus stays on it. */}
      <button
        type="button"
        className={styles.portion}
        aria-label={tea.cups ? "Put the tea away" : "Make a pot of tea"}
        aria-disabled={work !== null || why !== null}
        aria-describedby={note ? id : undefined}
        // The second click of a double click does not throw the tea away.
        onClick={(event) => {
          if (event.detail < 2) dispatch({ type: tea.cups ? "putTeaAway" : "makeTea" });
        }}
        onKeyDown={ignoreHeldEnter}
      >
        {tea.cups ? "Put away" : "Make tea"}
      </button>
      <div className={styles.short}>{note && <p id={id}>{note}</p>}</div>
    </div>
  );
}

/** The prep island: a tray for each pot at one press, and what lies here. */
export function IslandPanel({ game, dispatch }: PanelProps) {
  const { island, work } = game;
  const memory = useListMemory();
  const id = useId();
  const potsRef = useRef<HTMLUListElement>(null);
  /** Food was just put down: back to the top, where a tray is one press away. */
  const toPots = () => {
    const pots = potsRef.current!;
    pots.closest("[role=region]")!.scrollTop = 0;
    return pots.querySelector<HTMLElement>('[aria-disabled="false"]');
  };
  const why = cannotTake(game, {
    trays: island.trays.length > 0,
    lots: island.contents.length > 0,
  });

  return (
    <Sheet
      title="Prep island"
      closeLabel="Close"
      onClose={() => dispatch({ type: "closePanel" })}
      header={
        // Stays in the dialog, so a screen reader hears each change.
        <p className={styles.hand} role="status">
          {carrying(game) ?? memory.putAway}
        </p>
      }
    >
      {/* First, and each card keeps its height, so the same spot makes the next tray. */}
      <ul ref={potsRef} className={styles.pots} aria-label="Portion a tray">
        {potIds.map((potId) => {
          const { name, priceCents, needs } = menu[potId];
          const short = missingFood(island.contents, needs);
          const shortId = `${id}${potId}`;
          return (
            <li key={potId} className={styles.pot}>
              <p className={styles.name}>
                {name}
                <span className={styles.price}>{yuan(priceCents)}</span>
              </p>
              <p className={styles.needs}>{listed(needs)}</p>
              <button
                type="button"
                className={styles.portion}
                aria-label={`Portion a ${name} tray`}
                // Not `disabled`: it keeps focus, and says what is missing.
                aria-disabled={work !== null || short.length > 0}
                aria-describedby={short.length ? shortId : undefined}
                // The second click of a double click is not a second tray.
                onClick={(event) => {
                  if (event.detail < 2) dispatch({ type: "makeTray", potId });
                }}
                onKeyDown={ignoreHeldEnter}
              >
                Portion
              </button>
              <div className={styles.short}>
                {/* Unseen: it holds the room the longest answer needs. */}
                <p className={styles.room} aria-hidden="true">
                  {shortText(needs)}
                </p>
                {short.length > 0 && <p id={shortId}>{shortText(short)}</p>}
              </div>
            </li>
          );
        })}
      </ul>
      {/* Under the pots, so that it does not move them when it comes and goes. */}
      <TeaPot game={game} dispatch={dispatch} />
      {/* Under the cards, so that it does not move them when it comes and goes. */}
      {why && <p className={styles.why}>{why}</p>}
      <StorageList
        game={game}
        dispatch={dispatch}
        storage={island}
        memory={memory}
        afterPut={toPots}
      >
        <TrayList game={game} dispatch={dispatch} storage={island} memory={memory} />
      </StorageList>
    </Sheet>
  );
}
