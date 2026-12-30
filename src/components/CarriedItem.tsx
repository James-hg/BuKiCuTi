import { menu } from "../game/content/menu";
import { TRAYS_AT_ONCE } from "../game/content/service";
import type { GameSnapshot } from "../game/core/snapshot";
import { conditionOf } from "../game/kitchen/food";
import { trayCondition } from "../game/kitchen/tray";
import { weight } from "./format";
import { lotName } from "./lotText";
import { groupName, trayGroups } from "./TrayList.groups";
import styles from "./CarriedItem.module.css";

type Held = Pick<GameSnapshot, "hands" | "trays" | "dish" | "tea">;

const cups = (count: number) => `${count} ${count === 1 ? "cup" : "cups"}`;

/** What is in hand, in words: loose food, trays, a hot pot or tea. Null when empty. */
export function carrying({ hands, trays, dish, tea }: Held): string | null {
  if (tea.cups) return `Carrying tea · ${cups(tea.cups)}`;
  if (hands) return `Carrying ${lotName(hands.lot)} · ${weight(hands.grams)} · ${conditionOf(hands)}`;
  if (dish) {
    const { name } = menu[dish.tray.potId];
    if (dish.overdone) return `Carrying an overdone ${name} · For the bin`;
    if (trayCondition(dish.tray) === "Spoiled") return `Carrying a spoiled ${name} · For the bin`;
    return `Carrying a hot ${name}`;
  }
  if (!trays.length) return null;
  const listed = trayGroups(trays).map((group) => `${groupName(group)}, ${group.condition}`);
  return `Carrying ${trays.length} ${trays.length === 1 ? "tray" : "trays"} · ${listed.join(" · ")}`;
}

/**
 * Why some food listed on a sheet has no Take button, said once for the whole
 * sheet, or null. `lists` is what the sheet has to take.
 */
export function cannotTake(
  { hands, trays, dish, tea }: Held,
  lists: Readonly<{ trays: boolean; lots: boolean }>,
): string | null {
  if (!lists.trays && !lists.lots) return null;
  if (tea.cups) return "Pour the tea, or put it away at the island, before taking anything.";
  if (dish) return "Serve the hot pot, or throw it away, before taking anything.";
  if (hands) {
    return lists.trays ? `Put the ${lotName(hands.lot)} down before taking a tray.` : null;
  }
  const why = [
    lists.trays && trays.length >= TRAYS_AT_ONCE && "Three trays is all you can carry.",
    lists.lots && trays.length > 0 && "Put your trays down before taking loose food.",
  ].filter(Boolean);
  return why.join(" ") || null;
}

/** What is in hand, at the top of the view. Clicks pass through to the game. */
export function CarriedItem({ game }: { game: GameSnapshot }) {
  const words = carrying(game);
  return words ? <p className={styles.chip}>{words}</p> : null;
}
