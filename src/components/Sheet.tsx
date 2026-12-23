"use client";

import {
  useEffect,
  useEffectEvent,
  useId,
  useRef,
  type ReactNode,
  type RefObject,
} from "react";
import { ignoreHeldEnter } from "./keys";
import styles from "./Sheet.module.css";

/**
 * The paper sheet a panel is drawn on: a modal dialog, shown as soon as it
 * mounts. `onClose` runs once when the player closes it, and never because it
 * was unmounted.
 */
export function Sheet({
  title,
  header,
  children,
  footer,
  closeLabel,
  startOn,
  onClose,
}: Readonly<{
  title: string;
  /** Facts and messages, under the title. */
  header?: ReactNode;
  /** The only part that scrolls. */
  children: ReactNode;
  /** Above the close button. */
  footer?: ReactNode;
  closeLabel: string;
  /** Focused first. The close button if left out. */
  startOn?: RefObject<HTMLElement | null>;
  onClose: () => void;
}>) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const headingId = useId();
  // The latest `onClose` and `startOn`, without reopening the dialog for them.
  const closed = useEffectEvent(() => onClose());
  const focusFirst = useEffectEvent(() =>
    (startOn?.current ?? closeRef.current!).focus(),
  );

  useEffect(() => {
    const dialog = dialogRef.current!;
    // Strict Mode closes and reopens the dialog while the first "close" is
    // still queued. Only a dialog that is really shut counts.
    const onShut = () => {
      if (!dialog.open) closed();
    };
    dialog.addEventListener("close", onShut);
    dialog.showModal();
    focusFirst();
    return () => {
      dialog.removeEventListener("close", onShut);
      dialog.close();
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className={styles.panel}
      aria-labelledby={headingId}
      // Game keys listen on window and must not act behind the panel.
      onKeyDown={(event) => event.stopPropagation()}
      // What is under the pointer can move after the first click of a double
      // click. The second must not take focus or select whatever is there by then.
      onMouseDown={(event) => {
        if (event.detail > 1) event.preventDefault();
      }}
    >
      <header className={styles.header}>
        <h2 id={headingId} className={styles.title}>
          {title}
        </h2>
        {header}
      </header>
      {/* Focusable, so the arrow keys can scroll a long list. */}
      <div
        className={styles.body}
        role="region"
        aria-label={`${title} contents`}
        tabIndex={0}
      >
        {children}
      </div>
      <footer className={styles.footer}>
        {footer}
        <button
          ref={closeRef}
          type="button"
          className={styles.close}
          onClick={() => dialogRef.current?.close()}
          onKeyDown={ignoreHeldEnter}
        >
          {closeLabel}
        </button>
      </footer>
    </dialog>
  );
}
