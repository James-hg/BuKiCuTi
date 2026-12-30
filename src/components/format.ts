/** The game counts in whole cents, grams and minutes. Only here do they become text. */

const MINUTES_PER_DAY = 24 * 60;
const money = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "CNY",
  // Plain "¥", where this locale would write "CN¥".
  currencyDisplay: "narrowSymbol",
});

// Without "|| 0", -0 would read "-¥0.00".
export const yuan = (cents: number): string => money.format(cents / 100 || 0);

export const weight = (grams: number): string =>
  grams < 1000 ? `${grams} g` : `${grams / 1000} kg`;

/** How long something takes: "45 min", "2 h" or "3 h 20 min". */
export function duration(minutes: number): string {
  const [hours, rest] = [Math.floor(minutes / 60), minutes % 60];
  if (!hours) return `${rest} min`;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

/** A time on the clock, from the minutes since midnight. */
export function timeOfDay(minute: number): string {
  const hour = Math.floor(minute / 60);
  const past = String(minute % 60).padStart(2, "0");
  return `${hour % 12 || 12}:${past} ${hour < 12 ? "AM" : "PM"}`;
}

/** The time of `at`, with its day named if that is not the day of `now`. */
export function when(now: number, at: number): string {
  const day = (minutes: number) => Math.floor(minutes / MINUTES_PER_DAY) + 1;
  const time = timeOfDay(at % MINUTES_PER_DAY);
  const ahead = day(at) - day(now);
  if (ahead === 0) return time;
  const named = ahead === -1 ? "yesterday" : ahead === 1 ? "tomorrow" : `day ${day(at)}`;
  return `${named}, ${time}`;
}
