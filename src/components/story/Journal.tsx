import type { GameSnapshot } from "../../game/core/snapshot";
import type { PageId } from "../../game/story/story";
import { ignoreHeldEnter } from "../keys";
import { StoryCard } from "./StoryCard";
import styles from "./StoryCard.module.css";
import { lunches, lunchLine, PAGE_TITLES, pagesThere } from "./words";

/** The player's own shop: its pages, and each lunch as one line. */
export function Journal({
  game,
  onOpen,
  onBegin,
  onClose,
}: Readonly<{
  game: GameSnapshot;
  onOpen: (page: PageId) => void;
  /** For a game that has not joined the story. */
  onBegin: () => void;
  onClose: () => void;
}>) {
  const { story } = game;
  const days = lunches(story);
  return (
    <StoryCard
      title="Journal"
      onClose={onClose}
      footer={
        <button type="button" className={styles.button} data-start onClick={onClose} onKeyDown={ignoreHeldEnter}>
          Close
        </button>
      }
    >
      {!story.joined ? (
        <>
          <p>Nothing is written here yet.</p>
          <button type="button" className={styles.lesser} onClick={onBegin} onKeyDown={ignoreHeldEnter}>
            Begin the story
          </button>
        </>
      ) : (
        <>
          <h3 className={styles.heading}>{story.shopName}</h3>
          {pagesThere(story).map((page) => (
            <button
              key={page}
              type="button"
              className={styles.lesser}
              onClick={() => onOpen(page)}
              onKeyDown={ignoreHeldEnter}
            >
              {story.pages.includes(page) ? `${PAGE_TITLES[page]} (new)` : PAGE_TITLES[page]}
            </button>
          ))}
          <h3 className={styles.heading}>Lunches</h3>
          {days.length ? (
            <ul className={styles.lunches}>
              {days.map((shift) => (
                <li key={shift.day}>{lunchLine(shift)}</li>
              ))}
            </ul>
          ) : (
            <p>No lunch written down yet.</p>
          )}
        </>
      )}
    </StoryCard>
  );
}
