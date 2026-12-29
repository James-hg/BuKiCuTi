/** Which trays share a row. Apart from the list, as the hand and the bin ask too. */

import { menu, potIds, type PotId } from "../game/content/menu";
import type { Condition } from "../game/kitchen/food";
import { trayAge, trayCondition, type Tray } from "../game/kitchen/tray";

/** Trays of one pot in one condition, the oldest first. */
export type TrayGroup = Readonly<{
  /** The same for as long as the row holds a tray, so React keeps its buttons. */
  key: string;
  potId: PotId;
  condition: Condition;
  trays: readonly Tray[];
}>;

/** In the menu's order, and for one pot the row with the oldest tray first. */
export function trayGroups(trays: readonly Tray[]): TrayGroup[] {
  const oldestFirst = [...trays].sort((a, b) => trayAge(b) - trayAge(a));
  return potIds.flatMap((potId) => {
    const ofPot = oldestFirst.filter((tray) => tray.potId === potId);
    return [...new Set(ofPot.map(trayCondition))].map((condition) => ({
      key: `${potId}/${condition}`,
      potId,
      condition,
      trays: ofPot.filter((tray) => trayCondition(tray) === condition),
    }));
  });
}

/** "Garden pot", or "Garden pot × 3". */
export function groupName({ potId, trays }: TrayGroup): string {
  const { name } = menu[potId];
  return trays.length > 1 ? `${name} × ${trays.length}` : name;
}
