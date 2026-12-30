import { menu } from "../game/content/menu";
import type { GameSnapshot, GuestView, StoveView } from "../game/core/snapshot";
import { when } from "./format";
import { SPOIL_WARNING, spoilsIn } from "./ShopNews.words";
import styles from "./Tickets.module.css";

/** A guest with fewer game minutes of patience left than this stands out. */
export const HURRY = 10;

/** One line of the list, and whether it must stand out. */
type Line = Readonly<{ text: string; urgent: boolean }>;

const PLACES = ["First in line", "Second in line"];

/** A guest's line: the pot written down, where they are and how long they wait. */
export function guestLine({ ticket, place, state, patienceEnds, cup }: GuestView, now: number): Line {
  const pot = ticket ? menu[ticket].name : "Not asked yet";
  const spot = place === null ? "At the table" : PLACES[place];
  const where = cup ? `${spot} · has tea` : spot;
  if (patienceEnds === null) {
    return { text: `${pot} · ${where} · ${state === "done" ? "wants to pay" : "eating"}`, urgent: false };
  }
  const left = patienceEnds - now;
  const urgent = left < HURRY;
  return { text: `${pot} · ${where} · ${urgent ? "only " : ""}${left} min left`, urgent };
}

/** A pot's line: how it is getting on. */
export function potLine(pot: StoveView["pots"][number], now: number): Line {
  const { name } = menu[pot.potId];
  if (pot.state === "heating") {
    return { text: `${name}: heating, ready in ${pot.readyAt - now} min`, urgent: false };
  }
  if (pot.state === "overdone") return { text: `${name}: spoiled, for the bin`, urgent: true };
  const left = spoilsIn(pot, now);
  return left <= SPOIL_WARNING
    ? { text: `${name}: ready, spoils in ${left} min`, urgent: true }
    : { text: `${name}: ready to lift`, urgent: false };
}

function Lines({ name, lines }: Readonly<{ name: string; lines: readonly (Line & { id: string })[] }>) {
  if (!lines.length) return null;
  return (
    <ul className={styles.list} aria-label={name}>
      {lines.map(({ id, text, urgent }) => (
        // Told apart by a mark and a frame as well as by colour.
        <li key={id} className={urgent ? styles.urgent : undefined}>
          {urgent && <strong aria-hidden="true">! </strong>}
          {text}
        </li>
      ))}
    </ul>
  );
}

/** Who is waiting and what is on the fire, under the bar while the shop is open. */
export function Tickets({ game }: { game: GameSnapshot }): React.JSX.Element | null {
  const { shop, guests, stove, dishes, tableDirty, now } = game;
  if (shop.phase !== "open" && shop.phase !== "closing") return null;
  return (
    <div className={styles.tickets}>
      <p className={styles.until}>
        {shop.phase === "open" ? `Open until ${when(now, shop.closesAt!)}` : "The door is closed"}
      </p>
      <Lines
        name="Guests"
        lines={guests.map((guest) => ({ id: guest.id, ...guestLine(guest, now) }))}
      />
      <Lines
        name="On the stove"
        lines={stove.pots.map((pot) => ({ id: pot.id, ...potLine(pot, now) }))}
      />
      {/* Nobody can sit down until it is cleared. */}
      {tableDirty && <p>The table needs clearing.</p>}
      {!dishes.clean && <p className={styles.urgent}>No clean bowls. Wash up.</p>}
    </div>
  );
}
