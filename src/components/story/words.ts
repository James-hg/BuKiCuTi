/** What the journal and Auntie Luo say, and the figures behind it. */
import { menu } from "../../game/content/menu";
import { STARTING_MINUTE } from "../../game/content/newGame";
import { MORNING } from "../../game/content/service";
import { TEA } from "../../game/content/story";
import type { GameSnapshot } from "../../game/core/snapshot";
import type { Shift, Welcome } from "../../game/story/shift";
import type { PageId } from "../../game/story/story";
import { duration, yuan } from "../format";

/** A game that has not begun and has not been played: its first page is up. */
export const isUnnamed = ({ story, now }: GameSnapshot): boolean => story.joined === null && now === STARTING_MINUTE;

export const PAGE_TITLES: Readonly<Record<PageId, string>> = {
  founding: "My first lunch",
  waiting: "The line at my door",
};

/** The pages that are there, read or not, in the order of the story. */
export const pagesThere = ({ pages, read }: GameSnapshot["story"]): PageId[] =>
  (Object.keys(PAGE_TITLES) as PageId[]).filter((page) => pages.includes(page) || read.includes(page));

const NUMBERS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const inWords = (count: number): string => NUMBERS[count] ?? String(count);
const people = (count: number): string => (count === 1 ? "person" : "people");

export const ANSWERS: readonly Readonly<{ welcome: Welcome; name: string; about: string }>[] = [
  {
    welcome: "tea",
    name: "Tea for those who wait",
    about:
      `${yuan(TEA.costCents)} for ${inWords(TEA.cups)} cups, and your time to pour them. ` +
      `Each cup buys ${inWords(TEA.patience)} more minutes.`,
  },
  {
    welcome: "smallMenu",
    name: "A smaller menu",
    about:
      `Only ${menu.garden.name.replace(" pot", "")} and ${menu.mushroom.name.replace(" pot", "")} pots. ` +
      `Quicker to prepare, and you lose the ${yuan(menu.house.priceCents)} pot.`,
  },
  { welcome: "asItIs", name: "Leave it as it is", about: "Nothing changes." },
];

export const answerName = (welcome: Welcome): string => ANSWERS.find((each) => each.welcome === welcome)!.name;

/** Everybody who came and did not pay: turned away and sent off too. */
export const leftOf = ({ came, paid }: Shift): number => came - paid;

/**
 * What Auntie Luo says when the line first becomes a matter. The number is that
 * of the last lunch.
 */
export function luoSays({ story, now }: GameSnapshot): string {
  const last = story.shifts[story.shifts.length - 1];
  const left = last ? leftOf(last) : 0;
  if (!left) return "Your door was full today.";
  // A shop's day runs from one 7 AM to the next.
  const today = Math.floor((now - MORNING) / 1440) + 1;
  const when = last.day === today ? "today" : last.day === today - 1 ? "yesterday" : `on day ${last.day}`;
  return (
    `I saw ${inWords(left)} ${people(left)} leave your door ${when}. ` +
    "My cousin said he'd have stayed for a cup of tea."
  );
}

/** Whether no lunch has been held since the line became a matter. */
export const isNewMatter = ({ lineSince, shifts }: GameSnapshot["story"]): boolean =>
  lineSince !== null && !shifts.some((shift) => shift.day > lineSince);

export function foundingText(story: GameSnapshot["story"]): string {
  const lunch = story.shifts.find((shift) => shift.day === story.firstLunch);
  const opening = lunch
    ? `Day ${lunch.day}. My first lunch. ${lunch.paid} ${people(lunch.paid)} paid, and I took ${yuan(lunch.soldCents)}.`
    : "The first lunch is behind me.";
  return `${opening} It is a small room, but it is mine.`;
}

const newestFirst = (shifts: readonly Shift[]): Shift[] => [...shifts].sort((a, b) => b.day - a.day);

/** The lunches up to and with the day the line became a matter, and those since. */
export function beforeAndSince({ lineSince, shifts }: GameSnapshot["story"]) {
  const all = newestFirst(shifts);
  return {
    before: all.filter((shift) => shift.day <= lineSince!),
    since: all.filter((shift) => shift.day > lineSince!),
  };
}

export const counts = (shift: Shift): string => `${shift.came} came, ${shift.paid} paid, ${leftOf(shift)} left`;

/** One lunch as a line of the journal. */
export const lunchLine = (shift: Shift): string =>
  `Day ${shift.day} · ${duration(shift.minutes)} · ${counts(shift)} · sales ${yuan(shift.soldCents)}`;

export const lunches = ({ shifts }: GameSnapshot["story"]): Shift[] => newestFirst(shifts);
