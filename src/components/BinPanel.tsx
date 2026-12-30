"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { menu } from "../game/content/menu";
import type { GameSnapshot } from "../game/core/snapshot";
import { conditionOf } from "../game/kitchen/food";
import { trayCondition, trayGrams } from "../game/kitchen/tray";
import { carrying } from "./CarriedItem";
import { weight } from "./format";
import { ignoreHeldEnter } from "./keys";
import { lotName } from "./lotText";
import type { Dispatch, PanelProps } from "./panels";
import { Sheet } from "./Sheet";
import { trayGroups } from "./TrayList.groups";
import styles from "./BinPanel.module.css";

/**
 * Throws away what is in hand, and says what to announce: the loose food, the hot
 * pot, or the tray named. Null when the game refuses. `game` is the snapshot from
 * before.
 */
export function throwAway(game: GameSnapshot, dispatch: Dispatch, trayId?: string): string | null {
  if (trayId !== undefined) {
    const tray = game.trays.find(({ id }) => id === trayId);
    if (!tray || !dispatch({ type: "putTray", to: "bin", trayId }).ok) return null;
    return `Threw away a ${menu[tray.potId].name} tray, ${weight(trayGrams(tray))}`;
  }
  if (!dispatch({ type: "put", to: "bin" }).ok) return null;
  // Accepted, so there was a pot or food in hand.
  const { hands, dish } = game;
  if (dish) return `Threw away the ${menu[dish.tray.potId].name}, ${weight(trayGrams(dish.tray))}`;
  const { lot, grams } = hands!;
  return `Threw away ${weight(grams)} of ${lotName(lot)}`;
}

/** One thing in hand that can be thrown away, and what its button says. */
type Held = Readonly<{
  key: string;
  text: string;
  label: string;
  /** Said on the button when it would be a waste. */
  waste: string | null;
  /** Which trays the button is for, to find it again. */
  trayIds: readonly string[];
  /** The tray it throws. None for loose food or a pot. */
  trayId?: string;
}>;

function inHand({ hands, trays, dish }: GameSnapshot): Held[] {
  if (hands) {
    const fresh = conditionOf(hands) === "Fresh";
    const text = `Throw away ${weight(hands.grams)}`;
    const label = `${text} of ${lotName(hands.lot)}${fresh ? ". It is still fresh" : ""}`;
    return [{ key: "food", text, label, waste: fresh ? "It is still fresh" : null, trayIds: [] }];
  }
  if (dish) {
    const spoiled = dish.overdone || trayCondition(dish.tray) === "Spoiled";
    const kind = dish.overdone ? "overdone" : spoiled ? "spoiled" : "hot";
    const text = `Throw away the ${kind} ${menu[dish.tray.potId].name}`;
    const waste = spoiled ? null : "It can still be served";
    return [{ key: "pot", text, label: waste ? `${text}. ${waste}` : text, waste, trayIds: [] }];
  }
  const groups = trayGroups(trays);
  return groups.map((group) => {
    // The condition is named only when the same pot is carried in two.
    const two = groups.some((other) => other !== group && other.potId === group.potId);
    const { name } = menu[group.potId];
    const text = `Throw away a ${two ? `${group.condition} ${name}` : name} tray`;
    const waste = group.condition === "Fresh" ? "It is still fresh" : null;
    return {
      key: group.key,
      text,
      label: waste ? `${text}. ${waste}` : text,
      waste,
      trayIds: group.trays.map(({ id }) => id),
      trayId: group.trays[0].id,
    };
  });
}

/** The open bin. Nothing put in it comes out again. */
export function BinPanel({ game, dispatch }: PanelProps) {
  const { report } = game;
  const [said, setSaid] = useState("");
  const bodyRef = useRef<HTMLDivElement>(null);
  /** The button last used here, and the tray it was for. */
  const used = useRef<Readonly<{ button: HTMLElement; trayId?: string }> | null>(null);
  const held = inHand(game);

  // The button pressed can go. Move on to what is left in hand, or else to Close:
  // the sheet's own, and the last in it.
  useLayoutEffect(() => {
    const last = used.current;
    if (!last || last.button.isConnected) return;
    used.current = null;
    const body = bodyRef.current!;
    const buttons = body.closest("dialog")!.querySelectorAll("button");
    (
      body.querySelector<HTMLElement>(`[data-trays~="${last.trayId}"]`) ??
      body.querySelector<HTMLElement>("[data-trays]") ??
      buttons[buttons.length - 1]
    ).focus();
  }, [game]);

  return (
    <Sheet
      title="Bin"
      closeLabel="Close"
      onClose={() => dispatch({ type: "closePanel" })}
      header={
        // Stays in the dialog, so a screen reader hears each change.
        <p className={styles.hand} role="status">
          {carrying(game) ?? said}
        </p>
      }
    >
      <div ref={bodyRef}>
        {held.length ? (
          held.map(({ key, text, label, waste, trayIds, trayId }) => (
            <button
              key={key}
              type="button"
              className={styles.throw}
              data-trays={trayIds.join(" ")}
              aria-label={label}
              onFocus={(event) => {
                used.current = { button: event.currentTarget, trayId: trayIds[0] };
              }}
              // The second click of a double click is not meant for this.
              onClick={(event) => {
                if (event.detail >= 2) return;
                const next = throwAway(game, dispatch, trayId);
                if (next === null) return;
                used.current = { button: event.currentTarget, trayId: trayIds[0] };
                setSaid(next);
              }}
              onKeyDown={ignoreHeldEnter}
            >
              <span>{text}</span>
              {waste && <span className={styles.fresh}>{waste}</span>}
            </button>
          ))
        ) : (
          <p className={styles.note}>
            {game.tea.cups
              ? "Tea is put away at the island."
              : "Your hands are empty. Bring here what you want to throw away."}
          </p>
        )}
        <p className={styles.note}>{`Thrown away so far: ${weight(report.binnedGrams)}`}</p>
      </div>
    </Sheet>
  );
}
