const MINUTES_PER_DAY = 24 * 60;
/** Real seconds one game minute lasts. */
const SECONDS_PER_MINUTE = 0.5;

/** The one clock. Everything in the game happens on whole game minutes. */
export class Clock {
  /** Real seconds since the last whole game minute. */
  private spare = 0;

  /** `now` counts game minutes from midnight at the start of day 1. */
  constructor(public now: number) {}

  get day(): number {
    return Math.floor(this.now / MINUTES_PER_DAY) + 1;
  }

  get minuteOfDay(): number {
    return this.now % MINUTES_PER_DAY;
  }

  /** How many game minutes are due after `seconds` more of play. */
  minutesDue(seconds: number): number {
    if (!Number.isFinite(seconds) || seconds <= 0) return 0;
    this.spare += seconds;
    const due = Math.floor(this.spare / SECONDS_PER_MINUTE);
    this.spare -= due * SECONDS_PER_MINUTE;
    return due;
  }

  passMinute(): void {
    this.now += 1;
  }
}
