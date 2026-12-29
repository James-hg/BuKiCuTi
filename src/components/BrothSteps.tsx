"use client";

import { useId, useState } from "react";
import { brothSteps, type BrothStep } from "../game/content/menu";
import { PRACTICE_TIME } from "../game/content/service";
import { ignoreHeldEnter } from "./keys";
import styles from "./BrothSteps.module.css";

export const STEP_NAMES: Readonly<Record<BrothStep, string>> = {
  brownOnions: "Brown the onions",
  addBones: "Add the beef bones",
  addWater: "Pour in cold water",
  simmer: "Let it simmer",
};

/** As they lie before the player: mixed, and the same on every visit. */
export const MIXED_STEPS: readonly BrothStep[] = ["addBones", "simmer", "addWater", "brownOnions"];

type Props = Readonly<{
  /** Once, with all four. */
  onTry: (steps: readonly BrothStep[]) => void;
  /** While the player is at work. */
  waiting: boolean;
}>;

/** The four steps to put in order. */
export function BrothSteps({ onTry, waiting }: Props) {
  const [chosen, setChosen] = useState<readonly BrothStep[]>([]);
  const [wasWaiting, setWasWaiting] = useState(waiting);
  // Once the batch is done, the steps can be put in order again.
  if (waiting !== wasWaiting) {
    setWasWaiting(waiting);
    if (!waiting) setChosen([]);
  }
  return <StepList chosen={chosen} onChosen={setChosen} onTry={onTry} waiting={waiting} />;
}

/** The list for one order so far, apart so that tests can show any of them. */
export function StepList({
  chosen,
  onChosen,
  onTry,
  waiting,
}: Props &
  Readonly<{
    chosen: readonly BrothStep[];
    onChosen: (chosen: readonly BrothStep[]) => void;
  }>) {
  const reasonId = useId();
  const ready = chosen.length === brothSteps.length && !waiting;
  const reason = waiting
    ? "Wait until this batch is done."
    : ready
      ? ""
      : "Choose all four steps, in order.";

  /** Adds the step as the next one, or takes it out. */
  const press = (step: BrothStep) => {
    if (waiting) return;
    onChosen(
      chosen.includes(step) ? chosen.filter((other) => other !== step) : [...chosen, step],
    );
  };

  return (
    <div className={styles.steps}>
      <p>Press the steps in order. Press one again to take it out.</p>
      <ul className={styles.list}>
        {MIXED_STEPS.map((step) => {
          const place = chosen.indexOf(step) + 1;
          return (
            <li key={step}>
              <button
                type="button"
                className={styles.step}
                aria-label={place ? `Step ${place}: ${STEP_NAMES[step]}` : STEP_NAMES[step]}
                aria-disabled={waiting}
                data-chosen={place > 0}
                onClick={() => press(step)}
                onKeyDown={ignoreHeldEnter}
              >
                <span className={styles.place} aria-hidden="true">
                  {place || ""}
                </span>
                {STEP_NAMES[step]}
              </button>
            </li>
          );
        })}
      </ul>
      <button
        type="button"
        className={styles.try}
        aria-disabled={!ready}
        aria-describedby={reasonId}
        // The second click of a double click is not a new batch.
        onClick={(event) => {
          if (ready && event.detail < 2) onTry(chosen);
        }}
        onKeyDown={ignoreHeldEnter}
      >
        {`Try this order, ${PRACTICE_TIME} min`}
      </button>
      <p id={reasonId} className={styles.reason}>
        {reason}
      </p>
    </div>
  );
}
