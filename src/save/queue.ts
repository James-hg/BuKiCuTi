/**
 * Writes one value at a time. While one is being written, only the newest of the
 * rest waits, so an older value can never land on a newer one. The answer is for
 * the write that carried the value, or a newer one in its place. `write` must not
 * reject.
 */
export function newestOnly<T>(write: (value: T) => Promise<boolean>): (value: T) => Promise<boolean> {
  let newest: T;
  let underWay: Promise<unknown> = Promise.resolve();
  /** The write that is waiting its turn. */
  let next: Promise<boolean> | null = null;
  return (value) => {
    newest = value;
    next ??= underWay.then(() => {
      next = null;
      const written = write(newest);
      underWay = written;
      return written;
    });
    return next;
  };
}
