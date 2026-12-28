import { brothSteps, type BrothStep } from "../content/menu";

export type Teacher = "book" | "cook";
export type RecipeData = Readonly<{
  /** Who explained the missing step. Null while Grandpa's page is a riddle. */
  taughtBy: Teacher | null;
  /** How the last practice batch went. */
  lastTry: "good" | "burnt" | null;
  tries: number;
}>;

/** What the player knows of Grandpa's broth: first told, then done. */
export class Recipe {
  taughtBy: Teacher | null = null;
  lastTry: "good" | "burnt" | null = null;
  tries = 0;

  /** A good practice batch is what makes it theirs. */
  get learned(): boolean {
    return this.lastTry === "good";
  }

  practise(steps: readonly BrothStep[]): void {
    this.tries += 1;
    this.lastTry = steps.every((step, i) => step === brothSteps[i]) ? "good" : "burnt";
  }

  save(): RecipeData {
    const { taughtBy, lastTry, tries } = this;
    return { taughtBy, lastTry, tries };
  }

  load(data: RecipeData): void {
    this.taughtBy = data.taughtBy;
    this.lastTry = data.lastTry;
    this.tries = data.tries;
  }
}

/** Each step of the broth once, in any order. */
export const isBrothOrder = (steps: readonly BrothStep[]): boolean =>
  steps.length === brothSteps.length && brothSteps.every((step) => steps.includes(step));
