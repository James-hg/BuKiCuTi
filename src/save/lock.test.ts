import { expect, it } from "vitest";
import { takeLock } from "./lock";
import { fakeLocks } from "./lock.fake";

const take = (locks: Pick<LockManager, "request">) => takeLock(locks, 5, 2);

it("has one holder at a time, and gives up after a few tries", async () => {
  const locks = fakeLocks();
  const release = await take(locks);
  expect(release).not.toBeNull();
  expect(await take(locks)).toBeNull();
  release!();
  expect(await take(locks)).not.toBeNull();
});

it("waits for one who is just letting go", async () => {
  const locks = fakeLocks();
  const release = (await take(locks))!;
  const next = take(locks);
  setTimeout(() => {
    release();
    release();
  }, 3);
  expect(await next).not.toBeNull();
});

it("does not take a slow answer for another tab", async () => {
  expect(await takeLock(fakeLocks(30), 1, 1)).not.toBeNull();
});

it("carries on without a lock where there are none, or they are refused", async () => {
  expect(await takeLock(undefined)).not.toBeNull();
  const rejecting = { request: () => Promise.reject(new DOMException("no", "SecurityError")) };
  expect(await take(rejecting)).not.toBeNull();
  const throwing = {
    request: () => {
      throw new DOMException("no", "SecurityError");
    },
  };
  expect(await take(throwing)).not.toBeNull();
});
