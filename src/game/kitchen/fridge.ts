import { ROOM_C } from "../content/newGame";
import { wearPerMinute } from "./food";
import type { Storage, StorageData } from "./storage";

/** Degrees the inside can change in a minute. */
const COOLING_C = 0.1;
const WARMING_C = 0.1;
export const COLDEST_C = 1;
export const WARMEST_C = 10;

export type FridgeData = Readonly<{
  targetC: number;
  actualC: number;
  shelves: readonly StorageData[];
}>;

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

  save(): FridgeData {
    const { targetC, actualC, shelves } = this;
    return { targetC, actualC, shelves: shelves.map((shelf) => shelf.save()) };
  }

  /** Its door is shut: nobody has it open in a game just loaded. */
  load({ targetC, actualC, shelves }: FridgeData): void {
    this.targetC = targetC;
    this.actualC = actualC;
    this.doorOpen = false;
    this.shelves.forEach((shelf, i) => shelf.load(shelves[i]));
  }
}

/** Kept to tenths, so a long day adds up to round numbers. */
function towards(from: number, goal: number): number {
  const next =
    goal > from ? Math.min(goal, from + WARMING_C) : Math.max(goal, from - COOLING_C);
  return Math.round(next * 10) / 10;
}
