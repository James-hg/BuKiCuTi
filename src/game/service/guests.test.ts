import { describe, expect, it } from "vitest";
import type { PotId } from "../content/menu";
import { dice } from "./dice";
import { drawVisits, Guests, guestState, patienceEnds, practiceVisits, type Guest } from "./guests";

const OPEN = 660;
/** Guests who come at these minutes. */
function lineUp(...times: number[]): Guests {
  const guests = new Guests();
  const [first] = practiceVisits(1, 0);
  guests.list = times.map((arrivesAt, i) => ({ ...first, id: `g${i + 1}`, arrivesAt }));
  return guests;
}
const run = (guests: Guests, from: number, to: number) => {
  for (let now = from; now <= to; now++) guests.passMinute(now);
};
const who = (guests: Guests, id: string): Guest => guests.list.find((guest) => guest.id === id)!;
const states = (guests: Guests, now: number) => guests.list.map((guest) => guestState(guest, now));

describe("who comes", () => {
  it("is the same for the same seed and day, and different on another", () => {
    const draw = (seed: number, day: number) => JSON.stringify(drawVisits(seed, day, OPEN, 900));
    expect(draw(5, 2)).toBe(draw(5, 2));
    expect(draw(5, 2)).not.toBe(draw(5, 3).replaceAll("guest-3-", "guest-2-"));
    expect(draw(5, 2)).not.toBe(draw(6, 2));
  });

  it("is 6 to 10 guests in a full lunch and 3 to 5 in a short one, none near closing", () => {
    const full: number[] = [];
    for (let seed = 0; seed < 300; seed++) {
      const lunch = drawVisits(seed, 2, OPEN, 900);
      const short = drawVisits(seed, 2, OPEN, 780);
      full.push(lunch.length);
      expect(lunch.length).toBeGreaterThanOrEqual(6);
      expect(lunch.length).toBeLessThanOrEqual(10);
      expect(short.length).toBeGreaterThanOrEqual(3);
      expect(short.length).toBeLessThanOrEqual(5);
      expect(lunch[0].arrivesAt).toBe(OPEN + 5);
      expect(lunch.at(-1)!.arrivesAt).toBeLessThanOrEqual(880);
      expect(new Set(lunch.map(({ id }) => id)).size).toBe(lunch.length);
      lunch.slice(1).forEach(({ arrivesAt }, i) => {
        expect(arrivesAt - lunch[i].arrivesAt).toBeGreaterThanOrEqual(22);
        expect(arrivesAt - lunch[i].arrivesAt).toBeLessThanOrEqual(38);
      });
    }
    const mean = full.reduce((a, b) => a + b) / full.length;
    expect(mean).toBeGreaterThan(7);
    expect(mean).toBeLessThan(9);
  });

  it("wants every pot about as often as planned, in every look", () => {
    const all = Array.from({ length: 400 }, (_, seed) => drawVisits(seed, 2, OPEN, 900)).flat();
    const share = (potId: PotId) => all.filter(({ wants }) => wants === potId).length / all.length;
    expect(share("garden")).toBeCloseTo(0.3, 1);
    expect(share("mushroom")).toBeCloseTo(0.4, 1);
    expect(share("house")).toBeCloseTo(0.3, 1);
    expect(new Set(all.map(({ look }) => look))).toEqual(new Set([0, 1, 2]));
  });

  it("has not changed for a shop with no story", () => {
    const of = (seed: number, day: number, closes: number) =>
      drawVisits(seed, day, OPEN, closes).map(({ arrivesAt, wants, look }) => [arrivesAt, wants, look]);
    expect(of(1, 2, 900)).toEqual([
      [665, "mushroom", 1], [697, "mushroom", 1], [722, "house", 0], [760, "house", 1],
      [791, "house", 2], [814, "house", 2], [848, "garden", 1], [874, "garden", 2],
    ]);
    expect(of(42, 5, 780)).toEqual([[665, "house", 0], [692, "mushroom", 1], [714, "house", 2], [740, "mushroom", 0]]);
  });

  it("can come closer together, or want fewer pots", () => {
    const usual = drawVisits(5, 2, OPEN, 900);
    expect(drawVisits(5, 2, OPEN, 900, {})).toEqual(usual);
    const close = drawVisits(5, 2, OPEN, 900, { gap: { least: 10, most: 10 } });
    expect(close.map(({ arrivesAt }) => arrivesAt).slice(0, 3)).toEqual([665, 675, 685]);
    const plain = drawVisits(5, 2, OPEN, 900, { wanted: { garden: 1 } });
    expect(new Set(plain.map(({ wants }) => wants))).toEqual(new Set(["garden"]));
    expect(plain.map(({ arrivesAt }) => arrivesAt)).toEqual(usual.map(({ arrivesAt }) => arrivesAt));
  });

  it("is three guests on the practice day, none of whom needs beef", () => {
    expect(practiceVisits(1, 600).map(({ arrivesAt, wants }) => [arrivesAt, wants])).toEqual([
      [603, "garden"], [635, "mushroom"], [670, "garden"],
    ]);
  });
});

describe("a visit", () => {
  it("goes from the door to the table to the bill", () => {
    const guests = lineUp(10);
    run(guests, 1, 9);
    expect(guests.present(9)).toEqual([]);
    run(guests, 10, 12);
    expect(states(guests, 12)).toEqual(["atDoor"]);
    guests.takeOrder(who(guests, "g1"), "garden", 12);
    expect([12, 13, 14].map((now) => states(guests, now)[0])).toEqual(["sittingDown", "sittingDown", "seated"]);
    guests.serve(who(guests, "g1"), 20);
    expect([20, 34, 35].map((now) => states(guests, now)[0])).toEqual(["eating", "eating", "done"]);
    // Whoever has eaten waits for the bill as long as it takes.
    run(guests, 21, 500);
    expect(states(guests, 500)).toEqual(["done"]);
    guests.leave(who(guests, "g1"), "paid", 500);
    expect([states(guests, 500), guests.tableDirty]).toEqual([["gone"], true]);
  });

  it("ends at the door after 30 minutes without being asked", () => {
    const guests = lineUp(10);
    run(guests, 1, 39);
    expect(states(guests, 39)).toEqual(["atDoor"]);
    guests.passMinute(40);
    expect(who(guests, "g1")).toMatchObject({ left: "notAsked", leftAt: 40 });
    expect(guests.tableDirty).toBe(false);
  });

  it("ends 45 minutes after ordering without food, at the table or in line", () => {
    const guests = lineUp(10, 11);
    run(guests, 1, 12);
    guests.takeOrder(who(guests, "g1"), "garden", 12);
    guests.takeOrder(who(guests, "g2"), "garden", 20);
    expect(patienceEnds(who(guests, "g1"))).toBe(57);
    run(guests, 21, 56);
    expect(states(guests, 56)).toEqual(["seated", "ordered"]);
    guests.passMinute(57);
    // The table was never used, so the next one has it at once.
    expect(who(guests, "g1").left).toBe("waitedTooLong");
    expect(states(guests, 57)[1]).toBe("sittingDown");
    run(guests, 58, 65);
    expect(who(guests, "g2").left).toBe("waitedTooLong");
  });

  it("does not begin when two are already in line", () => {
    const guests = lineUp(10, 11, 12, 45);
    run(guests, 1, 12);
    expect(who(guests, "g3")).toMatchObject({ left: "lineFull", leftAt: 12 });
    expect(guests.line(12).map(({ id }) => id)).toEqual(["g1", "g2"]);
    run(guests, 13, 45);
    expect(states(guests, 45).at(-1)).toBe("atDoor");
  });

  it("keeps the next guest standing until the table is cleared", () => {
    const guests = lineUp(10, 11);
    run(guests, 1, 11);
    guests.takeOrder(who(guests, "g1"), "garden", 11);
    guests.takeOrder(who(guests, "g2"), "garden", 11);
    guests.serve(who(guests, "g1"), 14);
    guests.leave(who(guests, "g1"), "paid", 30);
    run(guests, 31, 33);
    expect(states(guests, 33)[1]).toBe("ordered");
    guests.clearTable(33);
    expect(states(guests, 33)[1]).toBe("sittingDown");
  });

  it("seats whoever ordered first, not whoever came first", () => {
    const guests = lineUp(10, 11);
    run(guests, 1, 11);
    guests.takeOrder(who(guests, "g2"), "garden", 11);
    guests.takeOrder(who(guests, "g1"), "garden", 12);
    expect(states(guests, 12)).toEqual(["ordered", "sittingDown"]);
  });
});

describe("closing", () => {
  it("sends off those not asked, forgets those to come, and keeps those with a ticket", () => {
    const guests = lineUp(10, 11, 50);
    run(guests, 1, 12);
    guests.takeOrder(who(guests, "g1"), "garden", 12);
    guests.stopComing(12);
    expect(guests.list.map(({ id, left }) => [id, left])).toEqual([["g1", null], ["g2", "closed"]]);
  });

  it("can send everybody home, and only a guest who ate leaves bowls", () => {
    const hungry = lineUp(10);
    run(hungry, 1, 10);
    hungry.takeOrder(who(hungry, "g1"), "garden", 10);
    hungry.sendHome(20);
    expect([hungry.present(20), hungry.tableDirty]).toEqual([[], false]);

    const fed = lineUp(10);
    run(fed, 1, 10);
    fed.takeOrder(who(fed, "g1"), "garden", 10);
    fed.serve(who(fed, "g1"), 13);
    fed.sendHome(20);
    expect([who(fed, "g1").left, fed.tableDirty]).toEqual(["closed", true]);
  });
});

it("rolls the same dice for the same seed, within bounds", () => {
  const roll = (seed: number) => {
    const { between } = dice(seed);
    return Array.from({ length: 200 }, () => between(3, 6));
  };
  expect(roll(4)).toEqual(roll(4));
  expect(new Set(roll(4))).toEqual(new Set([3, 4, 5, 6]));
});
