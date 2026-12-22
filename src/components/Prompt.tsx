import { useEffect, useRef } from "react";
import { FORM_FIELD } from "../game/renderer/mount";
import type { Site } from "../game/types";
import { ignoreHeldEnter } from "./keys";
import styles from "./Prompt.module.css";

/** A fresh press of E on its own, outside text fields. */
export function isActivation(event: KeyboardEvent): boolean {
  if (event.key !== "e" && event.key !== "E") return false;
  // A repeat means E was already held, perhaps since before the prompt showed.
  if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return false;
  const target = event.target as Partial<Element> | null;
  return !target?.closest?.(FORM_FIELD);
}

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
      // Safari does not focus a button it clicks, so ask rather than assume.
      onClick={(event) => onActivate(document.activeElement === event.currentTarget)}
      onKeyDown={ignoreHeldEnter}
    >
      <span>{site.label}</span>
      <kbd className={styles.key} aria-hidden="true">
        E
      </kbd>
    </button>
  );
}
