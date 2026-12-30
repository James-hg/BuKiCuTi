"use client";

import { useId, useLayoutEffect, useRef } from "react";
import { foods } from "../game/content/foods";
import { STOCK_STUDY_TIME } from "../game/content/service";
import { suppliers } from "../game/content/suppliers";
import type { GameSnapshot } from "../game/core/snapshot";
import { weight, when } from "./format";
import { ignoreHeldEnter } from "./keys";
import type { PanelProps } from "./panels";
import { useKeptFocus } from "./StovePanel.focus";
import styles from "./BookPanel.module.css";

/** Used in the lesson until the player has a day of their own to look back on. */
const EXAMPLE_GRAMS = 600;

/** How long each supplier takes, as in "2 hours or 8". */
const LEAD_TIMES = suppliers
  .map(({ leadMinutes }, index) => `${leadMinutes / 60}${index ? "" : " hours"}`)
  .join(" or ");

/** The lesson, with the figures of the food the player uses most of. */
export function lessonWords({ stock }: GameSnapshot): string {
  const most = [...stock.foods].sort((a, b) => b.usedPerDay - a.usedPerDay)[0];
  const use = most.usedPerDay
    ? `${weight(most.usedPerDay)} of ${foods[most.foodId].name.toLowerCase()}`
    : weight(EXAMPLE_GRAMS);
  return (
    `A delivery takes ${LEAD_TIMES}. If you use ${use} a day and order when the shelf ` +
    "is empty, tomorrow's lunch has none."
  );
}

/** What follows the figures, in each teacher's words. */
export const GRANDPA_COUNTS = "So pick a mark for each thing. When you are down to it, order, not after.";
export const SUPPLIER_SAYS = "So tell me your low mark, and ring when you reach it, not when you run out.";

/** Whether the lesson can be read: taught, and no longer being taught. */
const readable = ({ stock, work }: GameSnapshot) => stock.taughtBy !== null && work?.what !== "studyStock";

type Words = Readonly<{ label: string; hint: string; busy: string; timeId: string }>;

/**
 * The study button and the line under it, while the lesson is still to be had.
 * A function and not a component, so that tests can reach the button.
 */
function study({ game, dispatch }: PanelProps, { label, hint, busy, timeId }: Words) {
  const studying = game.work?.what === "studyStock";
  return (
    <>
      <button
        type="button"
        className={styles.action}
        aria-disabled={game.work !== null}
        aria-describedby={timeId}
        // The second click of a double click is not a second lesson.
        onClick={(event) => {
          if (event.detail < 2) dispatch({ type: "studyStock" });
        }}
        onKeyDown={ignoreHeldEnter}
      >
        {`${label}, ${STOCK_STUDY_TIME} min`}
      </button>
      <p id={timeId}>{studying ? `${busy} ${when(game.now, game.work!.until)}.` : hint}</p>
    </>
  );
}

/** As the lesson starts and ends, brings it clear of the work note and into view. */
function useShownWhileStudied(game: GameSnapshot) {
  const ref = useRef<HTMLElement>(null);
  const studying = game.work?.what === "studyStock";
  const was = useRef(studying);
  useLayoutEffect(() => {
    if (studying === was.current) return;
    was.current = studying;
    ref.current?.scrollIntoView({ block: "nearest" });
  }, [studying]);
  return ref;
}

/** The handbook's second page. Nothing on the first day. */
export function StockPage({ game, dispatch }: PanelProps) {
  const ref = useShownWhileStudied(game);
  const timeId = useId();
  if (!game.stock.mayStudy && !game.stock.taughtBy) return null;
  return (
    <section ref={ref} className={styles.page} data-busy={game.work !== null}>
      <h3 className={styles.heading}>Grandpa&rsquo;s shelf count</h3>
      <div role="status" className={styles.text}>
        {readable(game) && (
          <>
            <p>{lessonWords(game)}</p>
            <p>{GRANDPA_COUNTS}</p>
          </>
        )}
      </div>
      {!readable(game) &&
        study(
          { game, dispatch },
          { label: "Study", hint: "Or call Harbour Produce from the desk.", busy: "Reading it until", timeId },
        )}
    </section>
  );
}

/**
 * On the order sheet, by the telephone: the other way to learn it. Once the
 * handbook has taught it there is nothing here.
 */
export function StockCall({ game, dispatch }: PanelProps) {
  const kept = useKeptFocus();
  const timeId = useId();
  const ref = useShownWhileStudied(game);
  const { taughtBy, mayStudy } = game.stock;
  const calling = game.work?.what === "studyStock";
  const toCall = mayStudy || (taughtBy === "supplier" && calling);

  return (
    <div ref={kept} role="status">
      {(toCall || taughtBy === "supplier") && (
        <section ref={ref} className={styles.page} data-busy={calling}>
          <h3 className={styles.heading}>{toCall ? "When to reorder" : "Harbour Produce said"}</h3>
          {toCall ? (
            study(
              { game, dispatch },
              { label: "Call Harbour Produce", hint: "They can tell you when to order.", busy: "On the telephone until", timeId },
            )
          ) : (
            <blockquote>&ldquo;{`${lessonWords(game)} ${SUPPLIER_SAYS}`}&rdquo;</blockquote>
          )}
        </section>
      )}
    </div>
  );
}
