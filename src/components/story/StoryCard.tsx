"use client";

import { useEffect, useEffectEvent, useId, useLayoutEffect, useRef, type ReactNode } from "react";
import styles from "./StoryCard.module.css";

/**
 * A page of the story: a modal card over the game, any sheet and the pause
 * screen, whichever is up. Focus starts on the element marked `data-start`.
 * Without `onClose` it cannot be put away, by Escape or otherwise.
 */
export function StoryCard({
  title,
  wide = false,
  children,
  footer,
  onClose,
}: Readonly<{
  title: string;
  wide?: boolean;
  /** The only part that scrolls. */
  children: ReactNode;
  footer?: ReactNode;
  onClose?: () => void;
}>) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  /** Escape was pressed here, and will act once let go. */
  const escaped = useRef(false);
  const focusFirst = useEffectEvent(() =>
    dialogRef.current!.querySelector<HTMLElement>("[data-start]")?.focus(),
  );
  const shut = useEffectEvent(() => {
    const dialog = dialogRef.current!;
    // Strict Mode closes and reopens it while the first "close" is still queued.
    if (dialog.open) return;
    if (onClose) return onClose();
    dialog.showModal();
    focusFirst();
  });

  useEffect(() => {
    const dialog = dialogRef.current!;
    const before = document.activeElement as HTMLElement | null;
    const onShut = () => shut();
    dialog.addEventListener("close", onShut);
    dialog.showModal();
    focusFirst();
    return () => {
      dialog.removeEventListener("close", onShut);
      dialog.close();
      before?.focus({ preventScroll: true });
    };
  }, []);

  // A button can go with the change it made. Focus then stays on the card.
  useLayoutEffect(() => {
    if (dialogRef.current!.open && document.activeElement === document.body) focusFirst();
  });

  return (
    <dialog
      ref={dialogRef}
      className={wide ? `${styles.card} ${styles.wide}` : styles.card}
      aria-labelledby={headingId}
      // Game keys listen on window and must not act behind the card.
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key !== "Escape") return;
        event.preventDefault();
        escaped.current = !event.repeat;
      }}
      // On release, so that a held key does not go on to close what is below.
      onKeyUp={(event) => {
        event.stopPropagation();
        if (event.key !== "Escape" || !escaped.current) return;
        escaped.current = false;
        onClose?.();
      }}
    >
      <h2 id={headingId} className={styles.title}>
        {title}
      </h2>
      <div className={styles.body} role="region" aria-label={`${title} contents`} tabIndex={0}>
        {children}
      </div>
      {footer && <div className={styles.footer}>{footer}</div>}
    </dialog>
  );
}
