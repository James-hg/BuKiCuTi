import { useEffect, useRef } from "react";
import { FORM_FIELD } from "../game/renderer/mount";
import type { Site } from "../game/types";
import { ignoreHeldEnter } from "./keys";
import styles from "./Prompt.module.css";

/** A fresh press of `letter`, given in lower case, on its own and outside text fields. */
export function isFreshPress(event: KeyboardEvent, letter: string): boolean {
  if (event.key.toLowerCase() !== letter) return false;
  // A repeat means the key was already held, perhaps since before anyone listened.
  if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return false;
  const target = event.target as Partial<Element> | null;
  return !target?.closest?.(FORM_FIELD);
}

/**
 * Whether a click on the prompt should act. Not the second of a double click,
 * and not one whose press began while the prompt said something else: `began`
 * is what it said then, or null if unknown.
 */
export const isMeant = (detail: number, began: string | null, label: string): boolean =>
  detail < 2 && (began === null || began === label);

/** A fresh press of E, which does what the prompt says. */
export const isActivation = (event: KeyboardEvent): boolean => isFreshPress(event, "e");

/**
 * Offers what can be done at `site`, by click or by E. The key is heard only
 * while the prompt is on screen. With `takeFocus` it takes keyboard focus as it
 * appears. `onActivate` is told whether it had focus when used.
 */
export function Prompt({
  site,
  takeFocus,
  onActivate,
}: {
  site: Site;
  takeFocus: boolean;
  onActivate: (focused: boolean) => void;
}) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  /** What the button said as the press now on it began. */
  const began = useRef<string | null>(null);
  const begin = () => {
    began.current = site.label;
  };

  useEffect(() => {
    if (takeFocus) buttonRef.current?.focus();
  }, [takeFocus]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isActivation(event)) return;
      event.preventDefault();
      onActivate(document.activeElement === buttonRef.current);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onActivate]);

  return (
    <button
      ref={buttonRef}
      type="button"
      className={styles.button}
      aria-keyshortcuts="E"
      onPointerDown={begin}
      // Safari does not focus a button it clicks, so ask rather than assume.
      onClick={(event) => {
        const meant = isMeant(event.detail, began.current, site.label);
        began.current = null;
        if (meant) onActivate(document.activeElement === event.currentTarget);
      }}
      onKeyDown={(event) => {
        ignoreHeldEnter(event);
        // Space clicks only as it is let go.
        if (!event.repeat && (event.key === "Enter" || event.key === " ")) begin();
      }}
    >
      <span>{site.label}</span>
      <kbd className={styles.key} aria-hidden="true">
        E
      </kbd>
    </button>
  );
}
