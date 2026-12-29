"use client";

import { useId, useState } from "react";
import { foods } from "../game/content/foods";
import { BROTH_SERVINGS, brothNeeds, brothSteps, menu, type BrothStep } from "../game/content/menu";
import { BROTH_TIME, BROTH_TO_SPARE, PRACTICE_TIME } from "../game/content/service";
import { missingFood } from "../game/kitchen/storage";
import { BATCH } from "./BookPanel";
import { BrothSteps, STEP_NAMES } from "./BrothSteps";
import { weight, when } from "./format";
import { ignoreHeldEnter } from "./keys";
import type { PanelProps } from "./panels";
import { Sheet } from "./Sheet";
import { useKeptFocus } from "./StovePanel.focus";
import styles from "./StovePanel.module.css";

const servingsLeft = (count: number) => `${count} ${count === 1 ? "serving" : "servings"}`;

/** What to say of the step that spoiled the last practice batch. */
function hint(tried: readonly BrothStep[] | null): string {
  const early = tried?.find((step, i) => step !== brothSteps[i]);
  // The game keeps no record of the order, so it is gone with a closed sheet.
  return early ? `\u201c${STEP_NAMES[early]}\u201d came too early.` : "A step came too early.";
}

/** The stove and its broth: what is missing, the practice batch, then the real one. */
export function StovePanel({ game, dispatch }: PanelProps) {
  const [tried, setTried] = useState<readonly BrothStep[] | null>(null);
  return <StoveSheet game={game} dispatch={dispatch} tried={tried} onTried={setTried} />;
}

/** The sheet for one last try, apart so that tests can show any of them. */
export function StoveSheet({
  game,
  dispatch,
  tried,
  onTried,
}: PanelProps &
  Readonly<{
    tried: readonly BrothStep[] | null;
    onTried: (steps: readonly BrothStep[]) => void;
  }>) {
  const kept = useKeptFocus();
  const { taughtBy, learned, lastTry } = game.recipe;
  const practising = game.work?.what === "practise";
  // How a batch turned out shows when it is done, not when it goes on the fire.
  const burnt = lastTry === "burnt" && !practising;

  return (
    <Sheet title="Stove" closeLabel="Close" onClose={() => dispatch({ type: "closePanel" })}>
      <div ref={kept} className={styles.stove} data-busy={game.work !== null}>
        {!taughtBy ? (
          <>
            <p>Grandpa&rsquo;s pot is here, but you don&rsquo;t know how his broth begins.</p>
            <p>Read his handbook on the counter, or call the market cook from the desk.</p>
          </>
        ) : learned && !practising ? (
          <BrothOnStove game={game} dispatch={dispatch} />
        ) : (
          <>
            <div role="status">
              {burnt && (
                <p className={styles.burnt}>
                  <strong>It burnt.</strong> {hint(tried)}
                </p>
              )}
            </div>
            <p>
              {`Practice uses free samples from the pantry. A try takes ${PRACTICE_TIME} min and costs nothing else.`}
            </p>
            <BrothSteps
              waiting={game.work !== null}
              onTry={(steps) => {
                if (dispatch({ type: "practise", steps }).ok) onTried(steps);
              }}
            />
            {practising && <p>{`On the fire until ${when(game.now, game.work!.until)}.`}</p>}
          </>
        )}
      </div>
    </Sheet>
  );
}

/** Once the recipe is learned: the broth on the stove, and one press for more. Apart for tests. */
export function BrothOnStove({ game, dispatch }: PanelProps) {
  const reasonId = useId();
  const { servings, brothReadyAt, pots } = game.stove;
  const simmering = brothReadyAt !== null;
  const room = !simmering && servings <= BROTH_TO_SPARE;
  const missing = missingFood(game.island.contents, brothNeeds);

  return (
    <>
      <div role="status">
        {simmering ? (
          <>
            <p className={styles.state}>{`Simmering. Ready at ${when(game.now, brothReadyAt)}.`}</p>
            <p>{`${servingsLeft(servings)} left of the last batch.`}</p>
          </>
        ) : (
          <p className={styles.state}>
            {servings
              ? `Broth ready: ${servingsLeft(servings)} left.`
              : "The broth is yours. None is on the stove."}
          </p>
        )}
      </div>
      {pots.length > 0 && (
        <section>
          <h3 className={styles.heading}>On the fire</h3>
          <ul className={styles.list}>
            {pots.map((pot) => (
              <li key={pot.id}>
                {`${menu[pot.potId].name}: ${
                  pot.state === "heating"
                    ? `ready at ${when(game.now, pot.readyAt)}`
                    : pot.state === "ready"
                      ? "ready to lift"
                      : "left on too long"
                }`}
              </li>
            ))}
          </ul>
        </section>
      )}
      {room ? (
        <section className={styles.stove}>
          <h3 className={styles.heading}>A new batch</h3>
          <p>{`${BATCH} from the island make ${BROTH_SERVINGS} servings.`}</p>
          <ul className={styles.list}>
            {brothNeeds.map(({ foodId, grams }) => {
              const short = missing.find((need) => need.foodId === foodId)?.grams ?? 0;
              return (
                <li key={foodId}>
                  {`On the island: ${weight(grams - short)} of ${weight(grams)} ${foods[foodId].name.toLowerCase()}`}
                </li>
              );
            })}
          </ul>
          <button
            type="button"
            className={styles.cook}
            data-next
            aria-disabled={game.work !== null || missing.length > 0}
            aria-describedby={reasonId}
            // The second click of a double click is not a second batch.
            onClick={(event) => {
              if (event.detail < 2) dispatch({ type: "cookBroth" });
            }}
            onKeyDown={ignoreHeldEnter}
          >
            {`Cook a batch, ${BROTH_TIME} min`}
          </button>
          <p id={reasonId}>{missing.length ? "Bring what is short to the island first." : ""}</p>
        </section>
      ) : (
        !simmering && <p>{`Another batch fits once ${BROTH_TO_SPARE} servings or fewer are left.`}</p>
      )}
    </>
  );
}
