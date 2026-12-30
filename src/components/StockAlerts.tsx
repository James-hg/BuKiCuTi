"use client";

import { foods } from "../game/content/foods";
import type { GameSnapshot } from "../game/core/snapshot";
import { isLevel, MOST_LEVEL_GRAMS } from "../game/trade/alerts";
import { weight } from "./format";
import { ignoreHeldEnter } from "./keys";
import type { PanelProps } from "./panels";
import styles from "./StockAlerts.module.css";

const STEP_GRAMS = 100;

/** What "Suggest" fills in: one day's use, rounded up to a step. Null with no use to go on. */
export const suggested = (usedPerDay: number): number | null =>
  usedPerDay ? Math.min(MOST_LEVEL_GRAMS, Math.ceil(usedPerDay / STEP_GRAMS) * STEP_GRAMS) : null;

/** The level one step down or up, or null if there is no such step. */
export function stepped(level: number | null, by: -1 | 1): number | null {
  const next = (level ?? 0) + by * STEP_GRAMS;
  return isLevel(next) ? next : null;
}

type Food = GameSnapshot["stock"]["foods"][number];

function Row({ food, dispatch, busy }: Readonly<{ food: Food; dispatch: PanelProps["dispatch"]; busy: boolean }>) {
  const { foodId, grams, comingGrams, usedPerDay, level, low } = food;
  const { name } = foods[foodId];
  // Not `disabled` when there is nothing to do: focus would be lost to the page.
  const button = (label: string, to: number | null | undefined, text: string, className: string) => {
    const held = busy || to === undefined || to === level;
    return (
      <button
        type="button"
        className={className}
        aria-label={`${label}: ${name}`}
        aria-disabled={held}
        onClick={() => {
          if (!held) dispatch({ type: "setAlert", foodId, grams: to });
        }}
        onKeyDown={ignoreHeldEnter}
      >
        {text}
      </button>
    );
  };

  return (
    <li className={styles.food}>
      <p className={styles.name}>
        {name}
        {low && <span className={styles.low}> Running low</span>}
      </p>
      <p className={styles.figures}>
        {`Here ${weight(grams)} · Coming ${weight(comingGrams)} · A day uses ${usedPerDay ? weight(usedPerDay) : "nothing yet"}`}
      </p>
      <div className={styles.level} role="group" aria-label={`Warn level for ${name}`}>
        <span className={styles.warn}>Warn at</span>
        {button("Warn at less", stepped(level, -1) ?? undefined, "−", styles.step)}
        <output className={styles.count}>{level === null ? "Off" : weight(level)}</output>
        {button("Warn at more", stepped(level, 1) ?? undefined, "+", styles.step)}
        <div className={styles.words}>
          {button("Suggest a level", suggested(usedPerDay) ?? undefined, "Suggest", styles.word)}
          {button("Turn the warning off", null, "Off", styles.word)}
        </div>
      </div>
    </li>
  );
}

/** On the order sheet once learned: the level to warn at, food by food. */
export function StockAlerts({ game, dispatch }: PanelProps) {
  // Still on the telephone, or reading: it comes when that is done.
  if (!game.stock.taughtBy || game.work?.what === "studyStock") return null;
  return (
    <section>
      <h3 className={styles.heading}>Low stock alerts</h3>
      <ul className={styles.foods}>
        {game.stock.foods.map((food) => (
          <Row key={food.foodId} food={food} dispatch={dispatch} busy={game.work !== null} />
        ))}
      </ul>
    </section>
  );
}
