import { menu } from "../content/menu";
import type { DayResult } from "../service/result";
import { stayedForTea, type Guest } from "../service/guests";

/** What the player does for those who wait. */
export type Welcome = "tea" | "smallMenu" | "asItIs";
export const welcomes: readonly Welcome[] = ["tea", "smallMenu", "asItIs"];

/** One lunch, as it ended. */
export type Shift = Readonly<{
  day: number;
  /** From opening to closing time or closing early. */
  minutes: number;
  welcome: Welcome;
  came: number;
  paid: number;
  lost: DayResult["lost"];
  /** From the door to the order. Null if nobody ordered. */
  longestWait: number | null;
  soldCents: number;
  teaCents: number;
  cups: number;
  /** Ordered, or were served, after they would have left without the tea. */
  stayedForTea: number;
}>;

/** `guests` is everybody who came, all of them gone by now. */
export function makeShift(
  day: number,
  minutes: number,
  welcome: Welcome,
  guests: readonly Guest[],
  teaCents = 0,
): Shift {
  const lost: Shift["lost"] = {};
  for (const { left } of guests) {
    if (left && left !== "paid") lost[left] = (lost[left] ?? 0) + 1;
  }
  const paid = guests.filter(({ left }) => left === "paid");
  const waits = guests.flatMap(({ arrivesAt, orderedAt }) => (orderedAt === null ? [] : [orderedAt - arrivesAt]));
  return {
    day,
    minutes,
    welcome,
    came: guests.length,
    paid: paid.length,
    lost,
    longestWait: waits.length ? Math.max(...waits) : null,
    soldCents: paid.reduce((sum, { wants }) => sum + menu[wants].priceCents, 0),
    teaCents,
    cups: guests.filter(({ teaAt }) => teaAt !== undefined).length,
    stayedForTea: guests.filter(stayedForTea).length,
  };
}
