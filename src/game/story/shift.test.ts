import { expect, it } from "vitest";
import { practiceVisits, type Guest } from "../service/guests";
import { makeShift } from "./shift";

it("counts a lunch from its guests", () => {
  const [first] = practiceVisits(1, 0);
  const guest = (changed: Partial<Guest>): Guest => ({ ...first, ...changed });
  const guests = [
    guest({ wants: "house", arrivesAt: 10, orderedAt: 14, servedAt: 20, leftAt: 40, left: "paid" }),
    guest({ wants: "garden", arrivesAt: 30, orderedAt: 39, servedAt: 45, leftAt: 70, left: "paid" }),
    guest({ wants: "mushroom", arrivesAt: 50, orderedAt: 53, leftAt: 98, left: "waitedTooLong" }),
    guest({ arrivesAt: 60, leftAt: 90, left: "notAsked" }),
    guest({ arrivesAt: 61, leftAt: 91, left: "notAsked" }),
  ];
  expect(makeShift(3, 120, "tea", guests)).toEqual({
    day: 3,
    minutes: 120,
    welcome: "tea",
    came: 5,
    paid: 2,
    lost: { waitedTooLong: 1, notAsked: 2 },
    longestWait: 9,
    soldCents: 2300,
    teaCents: 0,
    cups: 0,
    stayedForTea: 0,
  });
  expect(makeShift(1, 0, "asItIs", [])).toMatchObject({ came: 0, longestWait: null, lost: {}, soldCents: 0 });
});

it("counts the cups, and those only the tea kept", () => {
  const [first] = practiceVisits(1, 0);
  const guest = (changed: Partial<Guest>): Guest => ({ ...first, arrivesAt: 10, ...changed });
  const asking = (orderedAt: number | null) => guest({ teaAt: 20, teaFor: "order", orderedAt });
  const fed = (servedAt: number | null) => guest({ teaAt: 20, teaFor: "food", orderedAt: 15, servedAt });
  const kept = (guests: Guest[]) => makeShift(1, 0, "tea", guests).stayedForTea;
  // Without tea they give up 30 minutes after coming, and 45 after ordering.
  expect([asking(39), asking(40), asking(null)].map((each) => kept([each]))).toEqual([0, 1, 0]);
  expect([fed(59), fed(60), fed(null)].map((each) => kept([each]))).toEqual([0, 1, 0]);
  // A cup poured while they waited to be asked does nothing for the food.
  expect(kept([guest({ teaAt: 20, teaFor: "order", orderedAt: 15, servedAt: 80 })])).toBe(0);
  expect(makeShift(1, 0, "tea", [asking(40), fed(59), guest({})], 200)).toMatchObject({
    teaCents: 200,
    cups: 2,
    stayedForTea: 1,
  });
});
