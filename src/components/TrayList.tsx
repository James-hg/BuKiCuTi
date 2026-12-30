"use client";

import { useId, useLayoutEffect, useRef } from "react";
import { menu } from "../game/content/menu";
import { TRAYS_AT_ONCE } from "../game/content/service";
import type { Command } from "../game/core/commands";
import type { GameSnapshot, StorageView } from "../game/core/snapshot";
import { trayGrams } from "../game/kitchen/tray";
import { weight } from "./format";
import { ignoreHeldEnter } from "./keys";
import type { Dispatch, PanelProps } from "./panels";
import { shortOfRoom, type useListMemory } from "./StorageList";
import { groupName, trayGroups, type TrayGroup } from "./TrayList.groups";
import styles from "./StorageList.module.css";

type Move = Extract<Command, { type: "takeTray" | "putTray" }>;

const takeKey = (storageId: string, { key }: TrayGroup) => `tray-take ${storageId} ${key}`;
const putKey = (storageId: string, { key }: TrayGroup) => `tray-put ${storageId} ${key}`;

/** `list` from the one at `index` on, then those before it, the nearest first. */
const from = <T,>(list: readonly T[], index: number) => [
  ...list.slice(index),
  ...list.slice(0, index).reverse(),
];

/**
 * Asks the game to move a tray. Says which button to focus, the first of these
 * that is still there, and what to announce. Null when nothing moved: a put there
 * is no room for is not even asked for. `game` is the snapshot from before.
 */
export function moveTray(
  game: GameSnapshot,
  dispatch: Dispatch,
  command: Move,
): Readonly<{ focus: readonly string[]; said: string }> | null {
  const storage = [...game.fridge.shelves, game.island].find(
    ({ id }) => id === (command.type === "takeTray" ? command.from : command.to),
  )!;
  const groups = trayGroups(command.type === "takeTray" ? storage.trays : game.trays);
  const index = groups.findIndex(({ trays }) => trays.some(({ id }) => id === command.trayId));
  const group = groups[index];
  const tray = group?.trays.find(({ id }) => id === command.trayId);
  if (command.type === "putTray" && tray && shortOfRoom(storage, { grams: trayGrams(tray) })) {
    return null;
  }
  if (!dispatch(command).ok) return null;
  if (command.type === "takeTray") {
    // More of the same, then another pot, then where to put it down again.
    return {
      focus: [...from(groups, index).map((each) => takeKey(storage.id, each)), putKey(storage.id, group)],
      said: "",
    };
  }
  return {
    focus: [...from(groups, index).map((each) => putKey(storage.id, each)), takeKey(storage.id, group)],
    said: `Put ${menu[group.potId].name} on ${storage.name}`,
  };
}

/**
 * The trays in one place: a row to take from for each pot and condition, and a
 * button for each such kind in hand to put one down. `memory` is the sheet's.
 */
export function TrayList({
  game,
  dispatch,
  storage,
  memory,
}: PanelProps &
  Readonly<{ storage: StorageView; memory: ReturnType<typeof useListMemory> }>) {
  const id = useId();
  const listRef = useRef<HTMLDivElement>(null);
  /** Where focus goes once a tray has moved. */
  const focusNext = useRef<readonly string[] | null>(null);
  /** The button last focused here, and the tray its row was about. */
  const used = useRef<Readonly<{ button: HTMLElement; trayId: string }> | null>(null);

  // A button can go: its tray moved, or changed condition and so its row. Move
  // on before focus is left on the page.
  useLayoutEffect(() => {
    const list = listRef.current;
    const wanted = focusNext.current;
    focusNext.current = null;
    if (!list) return;
    if (wanted) {
      const buttons = Array.from(list.querySelectorAll<HTMLElement>("[data-focus]"));
      wanted.map((key) => buttons.find((button) => button.dataset.focus === key))
        .find((button) => button)
        ?.focus();
      return;
    }
    const last = used.current;
    const { activeElement, body } = document;
    if (!last || last.button.isConnected || (activeElement && activeElement !== body)) return;
    list.querySelector<HTMLElement>(`[data-trays~="${last.trayId}"]`)?.focus();
  }, [game]);

  const move = (command: Move) => {
    const next = moveTray(game, dispatch, command);
    if (!next) return;
    memory.setPicking(null);
    memory.setPutAway(next.said);
    focusNext.current = next.focus;
  };

  const inHand = trayGroups(game.trays);
  const here = trayGroups(storage.trays);
  const free = !game.hands && !game.dish && !game.tea.cups && game.trays.length < TRAYS_AT_ONCE;
  const busy = game.work !== null;
  const remember = (group: TrayGroup) => (event: { currentTarget: HTMLElement }) => {
    used.current = { button: event.currentTarget, trayId: group.trays[0].id };
  };

  if (!here.length && !inHand.length) return null;
  return (
    <div ref={listRef}>
      {here.length > 0 && (
        <ul className={styles.lots} aria-label={`Trays, ${storage.name}`}>
          {here.map((group) => {
            const conditionId = `${id}${group.key}`;
            const [oldest] = group.trays;
            return (
              <li key={group.key} className={styles.lot}>
                <span className={styles.name}>
                  {groupName(group)}
                  <span id={conditionId} className={styles.condition} data-condition={group.condition}>
                    {group.condition}
                  </span>
                </span>
                <span className={styles.amount}>
                  {weight(group.trays.reduce((sum, tray) => sum + trayGrams(tray), 0))}
                </span>
                {free && (
                  <button
                    type="button"
                    className={styles.action}
                    data-focus={takeKey(storage.id, group)}
                    data-trays={group.trays.map((tray) => tray.id).join(" ")}
                    aria-label={`Take a ${menu[group.potId].name} tray from ${storage.name}`}
                    aria-describedby={conditionId}
                    aria-disabled={busy}
                    // The second click of a double click is not meant for this.
                    onClick={(event) => {
                      if (event.detail < 2)
                        move({ type: "takeTray", from: storage.id, trayId: oldest.id });
                    }}
                    onFocus={remember(group)}
                    onKeyDown={ignoreHeldEnter}
                  >
                    Take
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {inHand.map((group) => {
        const [oldest] = group.trays;
        const { name } = menu[group.potId];
        // The condition is named only when the same pot is carried in two.
        const two = inHand.some((other) => other !== group && other.potId === group.potId);
        const kind = two ? `${group.condition} ${name}` : name;
        const short = shortOfRoom(storage, { grams: trayGrams(oldest) });
        const shortId = `${id}${group.key}-short`;
        return (
          <div key={group.key}>
            <button
              type="button"
              className={styles.put}
              data-focus={putKey(storage.id, group)}
              data-trays={group.trays.map((tray) => tray.id).join(" ")}
              aria-label={`Put ${kind} here, ${storage.name}`}
              // Not `disabled` when there is no room: it could not be reached to ask why.
              aria-disabled={busy || short !== null}
              aria-describedby={short ? shortId : undefined}
              onClick={(event) => {
                if (event.detail < 2) move({ type: "putTray", to: storage.id, trayId: oldest.id });
              }}
              onFocus={remember(group)}
              onKeyDown={ignoreHeldEnter}
            >
              {`Put ${kind} here`}
            </button>
            {short && (
              <p id={shortId} className={styles.why}>
                {short}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}
