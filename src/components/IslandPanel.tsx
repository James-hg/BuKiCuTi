"use client";

import { useId, useRef } from "react";
import { foods } from "../game/content/foods";
import { menu, potIds, type Need } from "../game/content/menu";
import { missingFood } from "../game/kitchen/storage";
import { cannotTake, carrying } from "./CarriedItem";
import { dollars, weight } from "./format";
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
                <span className={styles.price}>{dollars(priceCents)}</span>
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
