import { potIds, type PotId } from "../content/menu";
import {
  DOOR_PATIENCE,
  EATING,
  FIRST_GUEST_AFTER,
  FOOD_PATIENCE,
  GUEST_GAP,
  GUEST_LOOKS,
  LAST_GUEST_BEFORE_CLOSING,
  LINE_LENGTH,
  practiceGuests,
  SITTING_DOWN,
  wantedShare,
} from "../content/service";
import { TEA } from "../content/story";
import { dice } from "./dice";

/** Why a guest went. Only "paid" is a good one. */
export type Leaving = "paid" | "lineFull" | "notAsked" | "turnedAway" | "waitedTooLong" | "closed";

/** One guest's visit, as the times at which things happened. */
export type Guest = Readonly<{
  id: string;
  /** Which of the painted guests they are. */
  look: number;
  wants: PotId;
  arrivesAt: number;
  /** The pot the player wrote down. */
  ticket: PotId | null;
  orderedAt: number | null;
  seatedAt: number | null;
  servedAt: number | null;
  leftAt: number | null;
  left: Leaving | null;
  /** When they were given a cup. Missing means none. */
  teaAt?: number;
  /** Which wait the cup lengthens: the one running as it was poured. */
  teaFor?: "order" | "food";
}>;

export type GuestState =
  /** Not here yet. The player is not told. */
  | "coming"
  /** In line, nobody has asked them yet. */
  | "atDoor"
  /** In line with a ticket, until the table is free. */
  | "ordered"
  | "sittingDown"
  /** At the table, waiting for food. */
  | "seated"
  | "eating"
  /** Finished, and wants to pay. */
  | "done"
  | "gone";

/** Read from their times, so it can never disagree with them. */
export function guestState(guest: Guest, now: number): GuestState {
  const { arrivesAt, orderedAt, seatedAt, servedAt, leftAt } = guest;
  if (leftAt !== null) return "gone";
  if (now < arrivesAt) return "coming";
  if (servedAt !== null) return now < servedAt + EATING ? "eating" : "done";
  if (seatedAt !== null) return now < seatedAt + SITTING_DOWN ? "sittingDown" : "seated";
  return orderedAt === null ? "atDoor" : "ordered";
}

/** When they will give up, or null if they will not. */
export function patienceEnds({ arrivesAt, orderedAt, servedAt, leftAt, teaFor }: Guest): number | null {
  if (servedAt !== null || leftAt !== null) return null;
  return orderedAt === null
    ? arrivesAt + DOOR_PATIENCE + (teaFor === "order" ? TEA.patience : 0)
    : orderedAt + FOOD_PATIENCE + (teaFor === "food" ? TEA.patience : 0);
}

/** Whether only the tea kept them: they ordered, or were served, after they would have gone. */
export const stayedForTea = ({ arrivesAt, orderedAt, servedAt, teaFor }: Guest): boolean =>
  teaFor === "order"
    ? orderedAt !== null && orderedAt >= arrivesAt + DOOR_PATIENCE
    : teaFor === "food" && servedAt !== null && servedAt >= orderedAt! + FOOD_PATIENCE;

const IN_LINE: readonly GuestState[] = ["atDoor", "ordered"];
const AT_TABLE: readonly GuestState[] = ["sittingDown", "seated", "eating", "done"];

const visit = (id: string, look: number, wants: PotId, arrivesAt: number): Guest => ({
  id, look, wants, arrivesAt,
  ticket: null, orderedAt: null, seatedAt: null, servedAt: null, leftAt: null, left: null,
});

/** The guests of the practice day, always the same. */
export const practiceVisits = (day: number, opensAt: number): Guest[] =>
  practiceGuests.map(({ after, wants }, i) =>
    visit(`guest-${day}-${i + 1}`, i % GUEST_LOOKS, wants, opensAt + after),
  );

/** How far apart guests come, and how often each pot is wanted. One left out is not wanted. */
export type VisitRules = Readonly<{
  gap?: Readonly<{ least: number; most: number }>;
  wanted?: Readonly<Partial<Record<PotId, number>>>;
}>;

/** Who comes on `day`. The same seed gives the same guests, so a reload changes nobody. */
export function drawVisits(
  seed: number,
  day: number,
  opensAt: number,
  closesAt: number,
  { gap = GUEST_GAP, wanted = wantedShare }: VisitRules = {},
): Guest[] {
  const { between, pick } = dice(seed + day * 7919);
  const wishes = potIds.flatMap((id) => Array<PotId>(wanted[id] ?? 0).fill(id));
  const guests: Guest[] = [];
  let at = opensAt + FIRST_GUEST_AFTER;
  while (at <= closesAt - LAST_GUEST_BEFORE_CLOSING) {
    const look = between(0, GUEST_LOOKS - 1);
    guests.push(visit(`guest-${day}-${guests.length + 1}`, look, pick(wishes), at));
    at += between(gap.least, gap.most);
  }
  return guests;
}

export type GuestsData = Readonly<{ list: readonly Guest[]; tableDirty: boolean }>;

/** Today's guests, and the one table they share. */
export class Guests {
  /** Everybody of today, those still to come and those gone included. */
  list: readonly Guest[] = [];
  /** Set when somebody has eaten there, until the player clears it. */
  tableDirty = false;

  /** Those here now, in the order they came. */
  present(now: number): Guest[] {
    return this.list.filter((guest) => !["coming", "gone"].includes(guestState(guest, now)));
  }

  /** Those by the door, the first to come first. */
  line(now: number): Guest[] {
    return this.list.filter((guest) => IN_LINE.includes(guestState(guest, now)));
  }

  atTable(now: number): Guest | undefined {
    return this.list.find((guest) => AT_TABLE.includes(guestState(guest, now)));
  }

  /** The first in line whom nobody has asked. */
  toAsk(now: number): Guest | undefined {
    return this.list.find((guest) => guestState(guest, now) === "atDoor");
  }

  /** Those in line who have had no cup, the first to come first. */
  withoutTea(now: number): Guest[] {
    return this.line(now).filter(({ teaAt }) => teaAt === undefined);
  }

  /** A cup each, while there are cups. Returns how many were poured. */
  pourTea(cups: number, now: number): number {
    const served = this.withoutTea(now).slice(0, cups);
    for (const guest of served) {
      this.change(guest, { teaAt: now, teaFor: guest.orderedAt === null ? "order" : "food" });
    }
    return served.length;
  }

  /** Tickets still waiting for food, the oldest first. */
  tickets(): Guest[] {
    return this.list
      .filter(({ orderedAt, servedAt, leftAt }) => orderedAt !== null && servedAt === null && leftAt === null)
      .sort((a, b) => a.orderedAt! - b.orderedAt!);
  }

  takeOrder(guest: Guest, ticket: PotId, now: number): void {
    this.change(guest, { ticket, orderedAt: now });
    this.seatNext(now);
  }

  serve(guest: Guest, now: number): void {
    this.change(guest, { servedAt: now });
  }

  leave(guest: Guest, left: Leaving, now: number): void {
    // Whoever has eaten leaves their bowls behind.
    if (guest.servedAt !== null) this.tableDirty = true;
    this.change(guest, { left, leftAt: now });
  }

  clearTable(now: number): void {
    this.tableDirty = false;
    this.seatNext(now);
  }

  passMinute(now: number): void {
    for (const guest of this.present(now)) {
      const patience = patienceEnds(guest);
      if (guest.arrivesAt === now && this.line(now).length > LINE_LENGTH) this.leave(guest, "lineFull", now);
      else if (patience !== null && now >= patience) {
        this.leave(guest, guest.orderedAt === null ? "notAsked" : "waitedTooLong", now);
      }
    }
    this.seatNext(now);
  }

  /** The door is shut: nobody else comes, and those not yet asked go. */
  stopComing(now: number): void {
    this.list = this.list.filter((guest) => guestState(guest, now) !== "coming");
    for (let guest = this.toAsk(now); guest; guest = this.toAsk(now)) this.leave(guest, "closed", now);
  }

  /** Everybody goes, whatever they were waiting for. */
  sendHome(now: number): void {
    this.stopComing(now);
    for (const guest of this.present(now)) this.leave(guest, "closed", now);
  }

  save(): GuestsData {
    return { list: this.list, tableDirty: this.tableDirty };
  }

  load({ list, tableDirty }: GuestsData): void {
    this.list = list;
    this.tableDirty = tableDirty;
  }

  /** Whoever ordered first sits down as soon as the table is free and clean. */
  private seatNext(now: number): void {
    if (this.tableDirty || this.atTable(now)) return;
    const [next] = this.tickets();
    if (next) this.change(next, { seatedAt: now });
  }

  private change(guest: Guest, to: Partial<Guest>): void {
    this.list = this.list.map((other) => (other.id === guest.id ? { ...other, ...to } : other));
  }
}
