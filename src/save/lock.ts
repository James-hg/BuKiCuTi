const NAME = "buki-save";
/** A page just reloaded or closed lets go within a moment, so ask a few times. */
const TRIES = 10;
const PAUSE_MS = 100;

/**
 * Takes the one lock of this browser on the save. Gives the function that lets it
 * go, or null if another tab keeps it. Never rejects. Without `locks`, or where
 * they are refused, the game carries on with no lock.
 */
export async function takeLock(
  locks: Pick<LockManager, "request"> | undefined,
  tries = TRIES,
  pauseMs = PAUSE_MS,
): Promise<(() => void) | null> {
  if (!locks) return () => {};
  for (let left = tries; left > 0; left--) {
    const letGo = await ask(locks);
    if (letGo) return letGo;
    await new Promise((resolve) => setTimeout(resolve, pauseMs));
  }
  return null;
}

/**
 * Asks once. Only the browser says that the lock is taken, never a time limit:
 * on a busy page its answer can be slow.
 */
const ask = (locks: Pick<LockManager, "request">): Promise<(() => void) | null> =>
  new Promise((resolve) => {
    const unlocked = () => resolve(() => {});
    try {
      locks
        .request(NAME, { ifAvailable: true }, (lock) => {
          if (!lock) return void resolve(null);
          // Held for as long as the promise given back is not settled.
          return new Promise<void>((letGo) => resolve(letGo));
        })
        .catch(unlocked);
    } catch {
      unlocked();
    }
  });
