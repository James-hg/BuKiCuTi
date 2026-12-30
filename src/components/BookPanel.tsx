"use client";

import { useId } from "react";
import { foods } from "../game/content/foods";
import { BROTH_SERVINGS, brothNeeds, brothSteps } from "../game/content/menu";
import { STUDY_TIME } from "../game/content/service";
import { STEP_NAMES } from "./BrothSteps";
import { weight, when } from "./format";
import { ignoreHeldEnter } from "./keys";
import type { PanelProps } from "./panels";
import { Sheet } from "./Sheet";
import { StockPage } from "./StockLesson";
import { useKeptFocus } from "./StovePanel.focus";
import styles from "./BookPanel.module.css";

/** What a batch takes, as in "500 g onions and 1 kg beef bones". */
export const BATCH = brothNeeds
  .map(({ foodId, grams }) => `${weight(grams)} ${foods[foodId].name.toLowerCase()}`)
  .join(" and ");

/** Grandpa's own words, once the stain can be read. */
export const GRANDPA_SAYS =
  "Brown the onions first, slow and dark, before any bone goes in. " +
  "Then lay the bones on top and let them catch a little colour. " +
  "Cold water over the lot, never hot, up to the shoulder of the pot. " +
  "Bring it up, turn it low and let it simmer. Don't hurry it, and don't stir.";

/** Grandpa's handbook: a page with a stain over how it begins, until taught. */
export function BookPanel({ game, dispatch }: PanelProps) {
  const kept = useKeptFocus();
  const timeId = useId();
  const reading = game.work?.what === "study";
  // Taught by either, but the page is only read once the studying is done.
  const readable = game.recipe.taughtBy !== null && !reading;
  const secondPage = game.stock.mayStudy || game.stock.taughtBy !== null;

  return (
    <Sheet
      title="Grandpa's handbook"
      closeLabel="Close book"
      onClose={() => dispatch({ type: "closePanel" })}
    >
      <div ref={kept} className={styles.page} data-busy={game.work !== null && !secondPage}>
        <h3 className={styles.heading}>Grandpa&rsquo;s broth</h3>
        <p>{`${BATCH}. Makes ${BROTH_SERVINGS} servings.`}</p>
        <div role="status" className={styles.text}>
          {readable && (
            <>
              <p>{GRANDPA_SAYS}</p>
              <ol className={styles.steps}>
                {brothSteps.map((step) => (
                  <li key={step}>{STEP_NAMES[step]}</li>
                ))}
              </ol>
            </>
          )}
        </div>
        {!readable && (
          <>
            <p className={styles.stain}>A brown stain covers how it begins.</p>
            <p>
              &hellip;then the bones. Cold water over the lot, and let it simmer, low and
              long.
            </p>
            <button
              type="button"
              className={styles.action}
              aria-disabled={game.work !== null}
              aria-describedby={timeId}
              // The second click of a double click is not a second lesson.
              onClick={(event) => {
                if (event.detail < 2) dispatch({ type: "study" });
              }}
              onKeyDown={ignoreHeldEnter}
            >
              {`Study the page, ${STUDY_TIME} min`}
            </button>
            <p id={timeId}>
              {reading
                ? `Reading it until ${when(game.now, game.work!.until)}.`
                : "The cook at the market would know too. Call from the desk."}
            </p>
          </>
        )}
      </div>
      <StockPage game={game} dispatch={dispatch} />
    </Sheet>
  );
}
