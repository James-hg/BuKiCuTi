const MINUTES_PER_DAY = 24 * 60;

export type ClockData = Readonly<{ now: number; spare: number }>;

/** The one clock. Everything in the game happens on whole game minutes. */
export class Clock {
  /** The part of the next game minute that has already passed, from 0 to 1. */
  private spare = 0;

  /** `now` counts game minutes from midnight at the start of day 1. */
  constructor(public now: number) {}

  get day(): number {
    return Math.floor(this.now / MINUTES_PER_DAY) + 1;
  }

  get minuteOfDay(): number {
    return this.now % MINUTES_PER_DAY;
  }

  /** When it is next `minuteOfDay`, never now. */
  next(minuteOfDay: number): number {
    const today = this.now - this.minuteOfDay + minuteOfDay;
    return today > this.now ? today : today + MINUTES_PER_DAY;
  }

  /** How many game minutes are due after `seconds` more, at `secondsPerMinute`. */
  minutesDue(seconds: number, secondsPerMinute: number): number {
    if (!Number.isFinite(seconds) || seconds <= 0) return 0;
    this.spare += seconds / secondsPerMinute;
    const due = Math.floor(this.spare);
    this.spare -= due;
    return due;
  }

  passMinute(): void {
    this.now += 1;
  }

  save(): ClockData {
    return { now: this.now, spare: this.spare };
  }

  load({ now, spare }: ClockData): void {
    this.now = now;
    this.spare = spare;
  }
}
