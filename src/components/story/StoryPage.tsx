import type { GameSnapshot } from "../../game/core/snapshot";
import type { Shift } from "../../game/story/shift";
import type { PageId } from "../../game/story/story";
import { duration, yuan } from "../format";
import { ignoreHeldEnter } from "../keys";
import { StoryCard } from "./StoryCard";
import styles from "./StoryCard.module.css";
import { answerName, beforeAndSince, foundingText, leftOf, PAGE_TITLES } from "./words";

/** One lunch with all the page says of it. `chosen`: there was already something to choose. */
function Lunch({ shift, chosen }: Readonly<{ shift: Shift; chosen: boolean }>) {
  const rows = [
    ["Open for", duration(shift.minutes)],
    ...(chosen ? [["Chosen", answerName(shift.welcome)] as const] : []),
    ["Came", shift.came],
    ["Paid", shift.paid],
    ["Left", leftOf(shift)],
    ["Longest wait", shift.longestWait === null ? "nobody ordered" : duration(shift.longestWait)],
    ["Sales", yuan(shift.soldCents)],
    ...(shift.teaCents
      ? ([
          ["Spent on tea", yuan(shift.teaCents)],
          ["Cups poured", shift.cups],
          ["Stayed for the tea", shift.stayedForTea],
        ] as const)
      : []),
  ] as const;
  return (
    <li>
      <strong>{`Day ${shift.day}`}</strong>
      <dl className={styles.facts}>
        {rows.map(([name, value]) => (
          <div key={name} style={{ display: "contents" }}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </li>
  );
}

/** Before the line was a matter, and since. No winner, score or advice. */
function Line({ story }: Readonly<{ story: GameSnapshot["story"] }>) {
  const { before, since } = beforeAndSince(story);
  return (
    <div className={styles.groups}>
      {[
        { name: "Before", shifts: before },
        { name: "Since", shifts: since },
      ].map(({ name, shifts }) => (
        <section key={name}>
          <h3 className={styles.heading}>{name}</h3>
          {name === "Since" && !shifts.some((shift) => shift.paid > 0) && <p>Nobody has paid since.</p>}
          <ul className={styles.lunches}>
            {shifts.map((shift) => (
              <Lunch key={shift.day} shift={shift} chosen={name === "Since"} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** A page of the journal, open. `onClose` counts it as read. */
export function StoryPage({
  page,
  game,
  onClose,
}: Readonly<{ page: PageId; game: GameSnapshot; onClose: () => void }>) {
  return (
    <StoryCard
      title={PAGE_TITLES[page]}
      wide={page === "waiting"}
      onClose={onClose}
      footer={
        <button type="button" className={styles.button} data-start onClick={onClose} onKeyDown={ignoreHeldEnter}>
          Keep playing
        </button>
      }
    >
      {page === "founding" ? <p>{foundingText(game.story)}</p> : <Line story={game.story} />}
    </StoryCard>
  );
}
