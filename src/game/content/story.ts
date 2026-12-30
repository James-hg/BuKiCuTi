import { wantedShare } from "./service";

/** The story in chapters. Numbers are trial values. */

export const SHOP_NAME_LENGTH = 24;
export const DEFAULT_SHOP_NAME = "Corner Hotpot";
/** The shortest and longest gap between guests once word has got round. */
export const BUSY_GAP = { least: 16, most: 26 } as const;
/** Lunches from the event to the end of chapter 2. */
export const LUNCHES_TO_JUDGE = 2;
/** What guests want once the menu is smaller: the two other pots, in their usual shares. */
export const SMALL_MENU_SHARE = { garden: wantedShare.garden, mushroom: wantedShare.mushroom } as const;
