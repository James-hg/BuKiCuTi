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
  });
  expect(makeShift(1, 0, "asItIs", [])).toMatchObject({ came: 0, longestWait: null, lost: {}, soldCents: 0 });
});
