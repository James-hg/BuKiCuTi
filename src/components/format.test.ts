import { describe, expect, it } from "vitest";
import { yuan, duration, timeOfDay, weight, when } from "./format";

it.each([
  [0, "¥0.00"],
  [1, "¥0.01"],
  [1400, "¥14.00"],
  [4000, "¥40.00"],
  [200_325, "¥2,003.25"],
])("shows %i cents as %s", (cents, text) => {
  expect(yuan(cents)).toBe(text);
});

it.each([
  [0, "0 g"],
  [500, "500 g"],
  [999, "999 g"],
  [1000, "1 kg"],
  [1250, "1.25 kg"],
  [1950, "1.95 kg"],
  [3000, "3 kg"],
])("shows %i g as %s", (grams, text) => {
  expect(weight(grams)).toBe(text);
});

it.each([
  [30, "30 min"],
  [60, "1 h"],
  [90, "1 h 30 min"],
  [120, "2 h"],
  [480, "8 h"],
  [1445, "24 h 5 min"],
])("says %i minutes take %s", (minutes, text) => {
  expect(duration(minutes)).toBe(text);
});

it.each([
  [0, "12:00 AM"],
  [5, "12:05 AM"],
  [425, "7:05 AM"],
  [719, "11:59 AM"],
  [720, "12:00 PM"],
  [780, "1:00 PM"],
  [1439, "11:59 PM"],
])("reads minute %i as %s", (minute, text) => {
  expect(timeOfDay(minute)).toBe(text);
});

it("never says minus nothing", () => {
  expect(yuan(-0)).toBe("¥0.00");
  expect(yuan(-300)).toBe("-¥3.00");
});

describe("when", () => {
  /** Game minutes at `hour`:`minute` on `day`. */
  const on = (day: number, hour: number, minute = 0) => (day - 1) * 1440 + hour * 60 + minute;

  it("gives the time alone on the same day", () => {
    expect(when(on(1, 7), on(1, 9, 5))).toBe("9:05 AM");
    expect(when(on(2, 23, 59), on(2, 0))).toBe("12:00 AM");
  });

  it("says tomorrow from the other side of midnight, however near", () => {
    expect(when(on(1, 23, 59), on(2, 0))).toBe("tomorrow, 12:00 AM");
    expect(when(on(1, 17), on(2, 1))).toBe("tomorrow, 1:00 AM");
  });

  it("says yesterday looking back over midnight", () => {
    expect(when(on(2, 0), on(1, 23, 59))).toBe("yesterday, 11:59 PM");
    expect(when(on(2, 7), on(1, 9, 5))).toBe("yesterday, 9:05 AM");
  });

  it("numbers a day further off, either way", () => {
    expect(when(on(1, 7), on(4, 1))).toBe("day 4, 1:00 AM");
    expect(when(on(2, 23), on(4, 0))).toBe("day 4, 12:00 AM");
    expect(when(on(4, 1), on(2, 23))).toBe("day 2, 11:00 PM");
  });
});
