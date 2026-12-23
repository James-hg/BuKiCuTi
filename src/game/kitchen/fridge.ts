import { ROOM_C } from "../content/newGame";
import { wearPerMinute } from "./food";
import type { Storage } from "./storage";

/** Degrees the inside can change in a minute. */
const COOLING_C = 0.1;
const WARMING_C = 0.1;
export const COLDEST_C = 1;
export const WARMEST_C = 10;

export class Fridge {
  actualC: number;
  doorOpen = false;

  constructor(
    readonly name: string,
    readonly shelves: readonly Storage[],
    public targetC: number,
  ) {
    this.actualC = targetC;
  }

  passMinute(): void {
    const goal = this.doorOpen ? ROOM_C : this.targetC;
    this.actualC = towards(this.actualC, goal);
    const wear = wearPerMinute(this.actualC);
    for (const shelf of this.shelves) shelf.wearBy(wear);
  }
}

/** Kept to tenths, so a long day adds up to round numbers. */
function towards(from: number, goal: number): number {
  const next =
    goal > from ? Math.min(goal, from + WARMING_C) : Math.max(goal, from - COOLING_C);
  return Math.round(next * 10) / 10;
}
