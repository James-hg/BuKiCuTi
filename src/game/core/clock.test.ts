import { expect, it } from "vitest";
import { Clock } from "./clock";

it("reads the day and the time of day", () => {
  const read = (now: number) => {
    const { day, minuteOfDay } = new Clock(now);
    return [day, minuteOfDay];
  };
  expect(read(0)).toEqual([1, 0]);
  expect(read(420)).toEqual([1, 420]);
  expect(read(1439)).toEqual([1, 1439]);
  expect(read(1440)).toEqual([2, 0]);
  expect(read(3 * 1440 + 5)).toEqual([4, 5]);
});

it("owes a minute for every half second, and keeps what is left over", () => {
  const clock = new Clock(0);
  expect(clock.minutesDue(0.25, 0.5)).toBe(0);
  expect(clock.minutesDue(0.25, 0.5)).toBe(1);
  expect(clock.minutesDue(1.75, 0.5)).toBe(3);
  expect(clock.minutesDue(0.25, 0.5)).toBe(1);
});

it.each([0, -1, NaN, Infinity, -Infinity])("owes nothing for %d seconds, and forgets nothing", (seconds) => {
  const clock = new Clock(0);
  clock.minutesDue(0.25, 0.5);
  expect(clock.minutesDue(seconds, 0.5)).toBe(0);
  expect(clock.minutesDue(0.25, 0.5)).toBe(1);
});

it("only moves when a minute passes", () => {
  const clock = new Clock(1439);
  clock.minutesDue(10, 0.5);
  expect(clock.now).toBe(1439);
  clock.passMinute();
  expect([clock.day, clock.minuteOfDay]).toEqual([2, 0]);
});
