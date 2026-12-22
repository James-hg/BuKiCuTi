import { useEffect } from "react";
import { FORM_FIELD } from "../game/renderer/mount";
import type { Site } from "../game/types";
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
 * while the prompt is on screen.
 */
export function Prompt({
  site,
  onActivate,
}: {
  site: Site;
  onActivate: () => void;
}) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isActivation(event)) return;
      event.preventDefault();
      onActivate();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onActivate]);

  return (
    <button
      type="button"
      className={styles.button}
      aria-keyshortcuts="E"
      onClick={onActivate}
      // A held Enter would otherwise click again with every repeat.
      onKeyDown={(event) => {
        if (event.repeat && event.key === "Enter") event.preventDefault();
      }}
    >
      <span>{site.label}</span>
      <kbd className={styles.key} aria-hidden="true">
        E
      </kbd>
    </button>
  );
}
