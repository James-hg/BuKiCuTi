import { expect, it } from "vitest";
import { newestOnly } from "./queue";

/** A writer whose writes finish when the test says so. */
function slowWriter() {
  const started: string[] = [];
  const finish: ((ok: boolean) => void)[] = [];
  const write = newestOnly((value: string) => {
    started.push(value);
    return new Promise<boolean>((resolve) => finish.push(resolve));
  });
  const settle = () => new Promise((resolve) => setTimeout(resolve));
  return { write, started, finish, settle };
}

it("writes one at a time, and of those that wait only the newest", async () => {
  const { write, started, finish, settle } = slowWriter();
  const a = write("a");
  await settle();
  const b = write("b");
  const c = write("c");
  await settle();
  expect(started).toEqual(["a"]);
  finish[0](true);
  await settle();
  expect(started).toEqual(["a", "c"]);
  finish[1](false);
  expect(await Promise.all([a, b, c])).toEqual([true, false, false]);
});

it("writes only the newest of several asked for at once", async () => {
  const { write, started, settle } = slowWriter();
  void write("a");
  void write("b");
  await settle();
  expect(started).toEqual(["b"]);
});

it("holds back a value asked for while the one that waited is written", async () => {
  const { write, started, finish, settle } = slowWriter();
  void write("a");
  await settle();
  void write("b");
  finish[0](true);
  await settle();
  void write("c");
  await settle();
  expect(started).toEqual(["a", "b"]);
  finish[1](true);
  await settle();
  expect(started).toEqual(["a", "b", "c"]);
});
