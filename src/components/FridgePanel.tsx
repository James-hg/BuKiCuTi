"use client";

import { useId } from "react";
import { ROOM_C } from "../game/content/newGame";
import { COLDEST_C, WARMEST_C } from "../game/kitchen/fridge";
import { cannotTake, carrying } from "./CarriedItem";
import { ignoreHeldEnter } from "./keys";
import type { Dispatch, PanelProps } from "./panels";
import { Sheet } from "./Sheet";
import { StorageList, useListMemory } from "./StorageList";
import { TrayList } from "./TrayList";
import styles from "./FridgePanel.module.css";

/** Asks for a target one degree colder or warmer than the game has now. */
export function turnDial(
  { fridge }: PanelProps["game"],
  dispatch: Dispatch,
  by: -1 | 1,
): void {
  dispatch({ type: "setFridge", targetC: fridge.targetC + by });
}

/** The open fridge: its temperature, and a list for each shelf. */
export function FridgePanel({ game, dispatch }: PanelProps) {
  const { fridge } = game;
  const why = cannotTake(game, {
    trays: fridge.shelves.some(({ trays }) => trays.length > 0),
    lots: fridge.shelves.some(({ contents }) => contents.length > 0),
  });
  const memory = useListMemory();
  const limitId = useId();
  const coldest = fridge.targetC <= COLDEST_C;
  const warmest = fridge.targetC >= WARMEST_C;
  const door = !fridge.doorOpen
    ? "Door shut"
    : fridge.actualC < ROOM_C
      ? "Warming: door open"
      : "Door open";

  return (
    <Sheet
      title={fridge.name}
      closeLabel="Close door"
      onClose={() => dispatch({ type: "closePanel" })}
      header={
        <>
          <p className={styles.status}>
            <span>{`Actual ${fridge.actualC}°C`}</span>
            <span>{door}</span>
          </p>
          <div className={styles.dial} role="group" aria-label="Fridge temperature">
            {/* Not `disabled` at a limit: focus would be lost. */}
            <button
              type="button"
              className={styles.turn}
              aria-label="Set the fridge 1°C colder"
              aria-disabled={coldest}
              aria-describedby={coldest ? limitId : undefined}
              onClick={() => turnDial(game, dispatch, -1)}
              onKeyDown={ignoreHeldEnter}
            >
              −
            </button>
            <output className={styles.target}>{`Target ${fridge.targetC}°C`}</output>
            <button
              type="button"
              className={styles.turn}
              aria-label="Set the fridge 1°C warmer"
              aria-disabled={warmest}
              aria-describedby={warmest ? limitId : undefined}
              onClick={() => turnDial(game, dispatch, 1)}
              onKeyDown={ignoreHeldEnter}
            >
              +
            </button>
            {(coldest || warmest) && (
              <span id={limitId} className={styles.limit}>
                {coldest ? "Coldest" : "Warmest"}
              </span>
            )}
          </div>
          <p className={styles.advice}>Food keeps best at 5°C or colder.</p>
          {/* Stays in the dialog, so a screen reader hears each change. */}
          <p className={styles.hand} role="status">
            {carrying(game) ?? memory.putAway}
          </p>
          {why && <p className={styles.why}>{why}</p>}
        </>
      }
    >
      {fridge.shelves.map((shelf) => (
        <StorageList
          key={shelf.id}
          game={game}
          dispatch={dispatch}
          storage={shelf}
          memory={memory}
        >
          <TrayList game={game} dispatch={dispatch} storage={shelf} memory={memory} />
        </StorageList>
      ))}
    </Sheet>
  );
}
