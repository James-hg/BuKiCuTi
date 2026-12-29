import { useLayoutEffect, useRef } from "react";

/**
 * A sheet about the broth changes by itself when the work ends. If the focused
 * button went with the change, focus goes on to the button marked `data-next`,
 * or else to Close, and never to the page.
 *
 * Give the ref to an element of the sheet that stays through the change.
 */
export function useKeptFocus() {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (document.activeElement !== document.body) return;
    const sheet = ref.current?.closest("dialog");
    const next =
      sheet?.querySelector<HTMLElement>("[data-next]") ??
      // Not `:last-child`: the work note is put into the footer after it.
      sheet?.querySelector<HTMLElement>("footer > button:last-of-type");
    next?.focus();
  });
  return ref;
}
