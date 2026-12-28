import {
  FIRST_OPENING,
  LAST_CLOSING,
  LATEST_OPENING,
  LATEST_PRACTICE,
  SECONDS_PER_MINUTE,
  SHORT_LUNCH_HOURS,
} from "../content/service";

export type Phase =
  /** Before opening. */
  | "morning"
  | "open"
  /** Nobody else comes, but somebody is still here. */
  | "closing"
  | "closed";

export type DayData = Readonly<{
  phase: Phase;
  practice: boolean;
  startedAt: number;
  closesAt: number | null;
  usedCentsBefore: number;
  binnedGramsBefore: number;
}>;

/** Where the shop is in its day. */
export class Day {
  phase: Phase = "morning";
  /** Until one lunch has been held: it opens at any time and few guests come. */
  practice = true;
  /** When this lunch ends. Null until the shop has opened. */
  closesAt: number | null = null;
  /** What had been used and thrown away when the day began, to tell today's part. */
  usedCentsBefore = 0;
  binnedGramsBefore = 0;

  constructor(
    /** When the day began. */
    public startedAt: number,
  ) {}

  /** Guests are here or may come, so the clock runs slowly. */
  get inService(): boolean {
    return this.phase === "open" || this.phase === "closing";
  }

  get secondsPerMinute(): number {
    return this.inService ? SECONDS_PER_MINUTE.open : SECONDS_PER_MINUTE.shut;
  }

  /** Whether the shop may open at this time of day. */
  mayOpen(minuteOfDay: number): boolean {
    if (this.phase !== "morning") return false;
    if (this.practice) return minuteOfDay <= LATEST_PRACTICE;
    return minuteOfDay >= FIRST_OPENING && minuteOfDay <= LATEST_OPENING;
  }

  open(now: number, minuteOfDay: number, hours: number): void {
    const latest = this.practice ? Infinity : now - minuteOfDay + LAST_CLOSING;
    this.phase = "open";
    this.closesAt = Math.min(now + (this.practice ? SHORT_LUNCH_HOURS : hours) * 60, latest);
  }

  /** The next day begins. */
  begin(now: number, usedCents: number, binnedGrams: number): void {
    if (this.closesAt !== null) this.practice = false;
    this.phase = "morning";
    this.closesAt = null;
    this.startedAt = now;
    this.usedCentsBefore = usedCents;
    this.binnedGramsBefore = binnedGrams;
  }

  save(): DayData {
    const { phase, practice, startedAt, closesAt, usedCentsBefore, binnedGramsBefore } = this;
    return { phase, practice, startedAt, closesAt, usedCentsBefore, binnedGramsBefore };
  }

  load(data: DayData): void {
    this.phase = data.phase;
    this.practice = data.practice;
    this.startedAt = data.startedAt;
    this.closesAt = data.closesAt;
    this.usedCentsBefore = data.usedCentsBefore;
    this.binnedGramsBefore = data.binnedGramsBefore;
  }
}
