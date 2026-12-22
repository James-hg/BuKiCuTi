import type { KeyboardEvent } from "react";

/**
 * For a button's `onKeyDown`: a held Enter would click again with every repeat,
 * even on a button that took focus only after the press.
 */
export function ignoreHeldEnter(
  event: Pick<KeyboardEvent, "key" | "repeat" | "preventDefault">,
): void {
  if (event.repeat && event.key === "Enter") event.preventDefault();
}
