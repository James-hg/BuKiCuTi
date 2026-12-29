/**
 * For tests: the browser's locks, as far as `takeLock` uses them: one name, asked
 * for with `ifAvailable`. `delayMs` is how long each answer takes.
 */
export function fakeLocks(delayMs = 0): Pick<LockManager, "request"> {
  let held = false;
  const request = async (_name: string, _options: LockOptions, run: (lock: object | null) => unknown) => {
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    if (held) return run(null);
    held = true;
    try {
      return await run({});
    } finally {
      held = false;
    }
  };
  return { request: request as unknown as LockManager["request"] };
}
