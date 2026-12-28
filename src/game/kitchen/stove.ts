import { BROTH_SERVINGS } from "../content/menu";
import { BROTH_TO_SPARE, BURNERS, HEATING, OVERDONE_AFTER, SIMMERING } from "../content/service";
import type { Tray } from "./tray";

/** A tray's food on the fire. It has its tray's id. */
export type HotPot = Readonly<{ tray: Tray; readyAt: number }>;
export type PotState = "heating" | "ready" | "overdone";
/** A pot off the fire, on its way to a guest or the bin. */
export type Dish = Readonly<{ tray: Tray; overdone: boolean }>;
export type StoveData = Readonly<{
  servings: number;
  brothReadyAt: number | null;
  pots: readonly HotPot[];
}>;

/** Read from its time, so it can never disagree with it. */
export function potState({ readyAt }: HotPot, now: number): PotState {
  if (now < readyAt) return "heating";
  return now < readyAt + OVERDONE_AFTER ? "ready" : "overdone";
}

/** The broth, and the pots heating beside it. */
export class Stove {
  /** Broth that is ready, in servings. */
  servings = 0;
  /** When the batch now simmering is done. */
  brothReadyAt: number | null = null;
  pots: readonly HotPot[] = [];

  get hasRoomForBroth(): boolean {
    return this.brothReadyAt === null && this.servings <= BROTH_TO_SPARE;
  }

  get hasFreeBurner(): boolean {
    return this.pots.length < BURNERS;
  }

  simmer(now: number): void {
    this.brothReadyAt = now + SIMMERING;
  }

  /** Takes a serving of broth and a free burner. */
  heat(tray: Tray, now: number): void {
    this.servings -= 1;
    this.pots = [...this.pots, { tray, readyAt: now + HEATING }];
  }

  lift(pot: HotPot, now: number): Dish {
    this.pots = this.pots.filter((other) => other !== pot);
    return { tray: pot.tray, overdone: potState(pot, now) === "overdone" };
  }

  passMinute(now: number): void {
    if (this.brothReadyAt === null || now < this.brothReadyAt) return;
    this.servings += BROTH_SERVINGS;
    this.brothReadyAt = null;
  }

  /** Broth is made fresh every morning. */
  pourAway(): void {
    this.servings = 0;
    this.brothReadyAt = null;
  }

  save(): StoveData {
    const { servings, brothReadyAt, pots } = this;
    return { servings, brothReadyAt, pots };
  }

  load(data: StoveData): void {
    this.servings = data.servings;
    this.brothReadyAt = data.brothReadyAt;
    this.pots = data.pots;
  }
}
