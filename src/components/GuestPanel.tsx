"use client";

import { useState } from "react";
import { menu, potIds, type PotId } from "../game/content/menu";
import type { Command } from "../game/core/commands";
import type { GameSnapshot } from "../game/core/snapshot";
import { trayCondition } from "../game/kitchen/tray";
import { yuan } from "./format";
import { ignoreHeldEnter } from "./keys";
import type { PanelProps } from "./panels";
import { Sheet } from "./Sheet";
import { useKeptFocus } from "./StovePanel.focus";
import styles from "./GuestPanel.module.css";

/** How many trays of this pot are portioned and still good, wherever they are. */
export function traysReady({ trays, island, fridge }: GameSnapshot, potId: PotId): number {
  return [...trays, ...island.trays, ...fridge.shelves.flatMap((shelf) => shelf.trays)].filter(
    (tray) => tray.potId === potId && trayCondition(tray) !== "Spoiled",
  ).length;
}

/** The guest at the door: what they ask for, and a press for the pot to write down. */
export function GuestPanel({ game, dispatch }: PanelProps) {
  // Whoever was to be asked as the sheet opened, and nobody else after them: the
  // next one must not slide in under the player's finger.
  const [guestId] = useState(() => game.guests.find(({ state }) => state === "atDoor")?.id);
  return <GuestSheet game={game} dispatch={dispatch} guestId={guestId} />;
}

/** The sheet about one guest, apart so that tests can show it once they have gone. */
export function GuestSheet({
  game,
  dispatch,
  guestId,
}: PanelProps & Readonly<{ guestId: string | undefined }>) {
  const kept = useKeptFocus();
  const guest = game.guests.find(({ id, state }) => id === guestId && state === "atDoor");
  const close = () => dispatch({ type: "closePanel" });
  const answer = (command: Command) => {
    if (dispatch(command).ok) close();
  };

  return (
    <Sheet title="At the door" closeLabel="Close" onClose={close}>
      <div ref={kept} className={styles.guest}>
        <div role="status">
          {!guest && (
            <p>
              {game.shop.phase === "open"
                ? "They gave up waiting and left."
                : "The door has closed, and they went home."}
            </p>
          )}
        </div>
        {guest && (
          <>
            <p className={styles.words}>{`\u201c${guest.words}\u201d`}</p>
            <p>{`They wait ${guest.patienceEnds! - game.now} more min to be asked.`}</p>
            {guest.cup && <p>They have a cup of tea.</p>}
            <ul className={styles.pots} aria-label="Write down a pot">
              {potIds.map((potId) => {
                const { name, priceCents } = menu[potId];
                const count = traysReady(game, potId);
                const ready = `${count} ${count === 1 ? "tray" : "trays"} ready`;
                return (
                  <li key={potId}>
                    <button
                      type="button"
                      className={styles.pot}
                      aria-label={`Write down ${name}, ${yuan(priceCents)}, ${ready}`}
                      // The second click of a double click is not meant for this.
                      onClick={(event) => {
                        if (event.detail < 2) answer({ type: "takeOrder", guestId: guest.id, potId });
                      }}
                      onKeyDown={ignoreHeldEnter}
                    >
                      <span className={styles.name}>{name}</span>
                      <span>{yuan(priceCents)}</span>
                      <span className={styles.ready}>{ready}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <button
              type="button"
              className={styles.turnAway}
              onClick={(event) => {
                if (event.detail < 2) answer({ type: "turnAway", guestId: guest.id });
              }}
              onKeyDown={ignoreHeldEnter}
            >
              Turn away
            </button>
          </>
        )}
      </div>
    </Sheet>
  );
}
