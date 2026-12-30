import {
  BUSY_GAP,
  DEFAULT_SHOP_NAME,
  LUNCHES_TO_JUDGE,
  SHOP_NAME_LENGTH,
  SMALL_MENU_SHARE,
} from "../content/story";
import { FIRST_GUEST_AFTER, practiceGuests } from "../content/service";
import type { Guest, VisitRules } from "../service/guests";
import { makeShift, welcomes, type Shift, type Welcome } from "./shift";

export type Chapter = 1 | 2 | 3; // 3: both are told, the shop goes on
export type PageId = "founding" | "waiting";
const pageIds: readonly PageId[] = ["founding", "waiting"];

export type StoryData = Readonly<{
  /** Null: an older game, not asked yet. False: they said no. */
  joined: boolean | null;
  shopName: string;
  chapter: Chapter;
  /** The day on which the line became a matter to decide. */
  lineSince: number | null;
  welcome: Welcome;
  shifts: readonly Shift[];
  /** History pages to be read, and those read. */
  pages: readonly PageId[];
  read: readonly PageId[];
}>;

/** The story as saved: what is shown, and what is only needed to carry on. */
export type StorySave = StoryData &
  Readonly<{
    /** The first day whose lunch belongs to chapter 2. */
    secondSince: number | null;
    /** When today's lunch opened, and when its door was shut. */
    openedAt: number | null;
    shutAt: number | null;
  }>;

export const shopNameLength = (name: string): number => [...name].length;

/** Which chapter the game is in, and what the lunches have shown. */
export class Story {
  joined: boolean | null = null;
  shopName = DEFAULT_SHOP_NAME;
  chapter: Chapter = 1;
  lineSince: number | null = null;
  welcome: Welcome = "asItIs";
  shifts: readonly Shift[] = [];
  pages: readonly PageId[] = [];
  read: readonly PageId[] = [];
  private secondSince: number | null = null;
  private openedAt: number | null = null;
  private shutAt: number | null = null;

  /** `practised`: the practice lunch is behind them, and with it chapter 1. */
  begin(shopName: string, today: number, practised: boolean): void {
    this.joined = true;
    this.shopName = shopName.trim() || DEFAULT_SHOP_NAME;
    if (!practised) return;
    this.chapter = 2;
    this.secondSince = today;
    this.pages = ["founding"];
  }

  decline(): void {
    this.joined = false;
  }

  choose(welcome: Welcome): void {
    this.welcome = welcome;
  }

  turnPage(page: PageId): void {
    this.pages = this.pages.filter((each) => each !== page);
    this.read = [...this.read, page];
  }

  /** How today's guests differ from those of a shop with no story. */
  visitRules(practice: boolean): VisitRules {
    if (!this.joined || this.chapter === 1 || practice) return {};
    return { gap: BUSY_GAP, wanted: this.welcome === "smallMenu" ? SMALL_MENU_SHARE : undefined };
  }

  lunchOpened(now: number): void {
    this.openedAt = now;
    this.shutAt = null;
  }

  doorShut(now: number): void {
    this.shutAt = now;
  }

  /** Today's lunch is over and `guests` have all gone. */
  lunchEnded(
    day: number,
    guests: readonly Guest[],
    now: number,
    closesAt: number,
    practice: boolean,
    teaCents = 0,
  ): void {
    if (!this.joined || this.shifts.some((shift) => shift.day === day)) return;
    const shut = this.shutAt ?? Math.min(now, closesAt);
    // A save from before the story does not say when it opened. The first guest tells.
    const after = practice ? practiceGuests[0].after : FIRST_GUEST_AFTER;
    const opened = this.openedAt ?? (guests.length ? guests[0].arrivesAt - after : shut);
    const shift = makeShift(day, Math.max(0, shut - opened), this.welcome, guests, teaCents);
    this.shifts = [...this.shifts, shift];

    if (this.chapter === 1) {
      if (shift.paid && !this.has("founding")) this.pages = [...this.pages, "founding"];
    } else if (this.chapter === 2) {
      this.weighLine(day, guests);
    }
  }

  /** A new day has begun. */
  morningBegan(today: number): void {
    if (this.chapter !== 1 || !this.has("founding")) return;
    this.chapter = 2;
    this.secondSince = today;
  }

  /**
   * The day of the lunch that ended chapter 1: the first in which somebody paid,
   * if chapter 2 had not begun by then. Null for an older game, which has none.
   */
  get firstLunch(): number | null {
    const { secondSince } = this;
    const lunch = this.shifts.find((shift) => shift.paid > 0 && (secondSince === null || shift.day < secondSince));
    return lunch ? lunch.day : null;
  }

  data(): StoryData {
    const { joined, shopName, chapter, lineSince, welcome, shifts, pages, read } = this;
    return { joined, shopName, chapter, lineSince, welcome, shifts, pages, read };
  }

  save(): StorySave {
    const { secondSince, openedAt, shutAt } = this;
    return { ...this.data(), secondSince, openedAt, shutAt };
  }

  /** Throws on damaged data, which makes the whole save unreadable. */
  load(saved: StorySave): void {
    // Lunches from before the tea had none of it.
    const data = Array.isArray(saved.shifts)
      ? { ...saved, shifts: saved.shifts.map((shift) => ({ ...NO_TEA, ...shift })) }
      : saved;
    if (!isSound(data)) throw new Error("Damaged story");
    const { joined, shopName, chapter, lineSince, welcome, shifts, pages, read } = data;
    Object.assign(this, { joined, shopName, chapter, lineSince, welcome, shifts, pages, read });
    this.secondSince = data.secondSince;
    this.openedAt = data.openedAt;
    this.shutAt = data.shutAt;
  }

  private has(page: PageId): boolean {
    return this.pages.includes(page) || this.read.includes(page);
  }

  /** In chapter 2: whether the line is now to be decided, or has been judged long enough. */
  private weighLine(day: number, guests: readonly Guest[]): void {
    if (this.lineSince === null) {
      const lunches = this.shifts.filter((shift) => shift.day >= this.secondSince!).length;
      const unserved = guests.some(({ left, servedAt }) => left !== null && servedAt === null);
      if (unserved || lunches >= 2) this.lineSince = day;
      return;
    }
    // There is one lunch a day, so those of later days began after it was set.
    if (this.shifts.filter((shift) => shift.day > this.lineSince!).length < LUNCHES_TO_JUDGE) return;
    this.chapter = 3;
    this.pages = [...this.pages, "waiting"];
  }
}

const NO_TEA = { teaCents: 0, cups: 0, stayedForTea: 0 };
const isCount = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 0;
const orNull = (value: unknown) => value === null || isCount(value);

function isShift(shift: Shift): boolean {
  const { day, minutes, welcome, came, paid, lost, longestWait, soldCents } = shift;
  const { teaCents, cups, stayedForTea } = shift;
  return (
    [day, minutes, came, paid, soldCents, teaCents, cups, stayedForTea].every(isCount) &&
    cups <= came &&
    stayedForTea <= cups &&
    welcomes.includes(welcome) &&
    paid <= came &&
    orNull(longestWait) &&
    typeof lost === "object" &&
    Object.entries(lost).every(
      ([reason, count]) =>
        ["lineFull", "notAsked", "turnedAway", "waitedTooLong", "closed"].includes(reason) && isCount(count),
    )
  );
}

/** Whether the parts are of the right kinds and could have come about together. */
function isSound(data: StorySave): boolean {
  const { joined, shopName, chapter, lineSince, welcome, shifts, pages, read } = data;
  const { secondSince, openedAt, shutAt } = data;
  if (!Array.isArray(shifts) || !Array.isArray(pages) || !Array.isArray(read)) return false;
  const all = [...pages, ...read];
  const kinds =
    [true, false, null].includes(joined) &&
    typeof shopName === "string" &&
    shopName.length > 0 &&
    shopNameLength(shopName) <= SHOP_NAME_LENGTH &&
    [1, 2, 3].includes(chapter) &&
    [lineSince, secondSince, openedAt, shutAt].every(orNull) &&
    welcomes.includes(welcome) &&
    shifts.every(isShift) &&
    all.every((page) => pageIds.includes(page)) &&
    new Set(all).size === all.length;
  if (!kinds) return false;
  // Nothing happens to a game that has not joined.
  if (!joined) return chapter === 1 && lineSince === null && welcome === "asItIs" && !shifts.length && !all.length;
  return (
    new Set(shifts.map(({ day }) => day)).size === shifts.length &&
    (chapter === 1 ? lineSince === null && secondSince === null : secondSince !== null && all.includes("founding")) &&
    (chapter === 3) === all.includes("waiting") &&
    (chapter !== 3 || lineSince !== null) &&
    (welcome === "asItIs" || lineSince !== null)
  );
}
