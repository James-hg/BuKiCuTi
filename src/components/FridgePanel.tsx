"use client";

import { carrying } from "./CarriedItem";
import type { PanelProps } from "./panels";
import { Sheet } from "./Sheet";
import { StorageList, useListMemory } from "./StorageList";
import styles from "./FridgePanel.module.css";

/** The open fridge: its temperature, and a list for each shelf. */
export function FridgePanel({ game, dispatch }: PanelProps) {
  const { fridge, hands } = game;
  const memory = useListMemory();

  return (
    <Sheet
      title={fridge.name}
      closeLabel="Close door"
      onClose={() => dispatch({ type: "closePanel" })}
      header={
        <>
          <p className={styles.status}>
            <span>{`Actual ${fridge.actualC}°C`}</span>
            <span>{`Target ${fridge.targetC}°C`}</span>
            <span>{fridge.doorOpen ? "Door open" : "Door shut"}</span>
          </p>
          {/* Stays in the dialog, so a screen reader hears each change. */}
          <p className={styles.hand} role="status">
            {hands ? carrying(hands) : memory.putAway}
          </p>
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
        />
      ))}
    </Sheet>
  );
}
