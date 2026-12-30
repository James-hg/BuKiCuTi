/** How a day of service runs, in game minutes unless said otherwise. Trial values. */

/** Real seconds one game minute lasts, with the shop shut and with it open. */
export const SECONDS_PER_MINUTE = { shut: 0.5, open: 2 } as const;

export const MORNING = 7 * 60;
/** Guests come between these, except on the practice day. */
export const FIRST_OPENING = 11 * 60;
export const LAST_CLOSING = 15 * 60;
export const LATEST_OPENING = 14 * 60;
export const FULL_LUNCH_HOURS = 4;
export const SHORT_LUNCH_HOURS = 2;
/** The practice day may open at any time up to this. */
export const LATEST_PRACTICE = 22 * 60;
/** When the practice guests come, and what they want: nothing that needs beef. */
export const practiceGuests = [
  { after: 3, wants: "garden" },
  { after: 35, wants: "mushroom" },
  { after: 70, wants: "garden" },
] as const;

/** On other days: the first guest, and then the shortest and longest gap to the next. */
export const FIRST_GUEST_AFTER = 5;
export const GUEST_GAP = { least: 22, most: 38 } as const;
/** Nobody comes this shortly before closing. */
export const LAST_GUEST_BEFORE_CLOSING = 20;
/** How often each pot is wanted, out of all of them together. */
export const wantedShare = { garden: 3, mushroom: 4, house: 3 } as const;
export const GUEST_LOOKS = 3;

/** How many can wait inside the door. */
export const LINE_LENGTH = 2;
/** How long guests wait to be asked, and then for their food. */
export const DOOR_PATIENCE = 30;
export const FOOD_PATIENCE = 45;
export const SITTING_DOWN = 2;
export const EATING = 15;

/** The stove. */
export const BURNERS = 2;
export const HEATING = 10;
/** A pot left on this long after it was ready is spoiled. */
export const OVERDONE_AFTER = 20;
export const SIMMERING = 90;
/** The most broth that may stand on the stove before another batch is started. */
export const BROTH_TO_SPARE = 8;

/** How long the player is busy. */
export const STUDY_TIME = 20;
export const STOCK_STUDY_TIME = 15;
export const PRACTICE_TIME = 10;
export const BROTH_TIME = 5;
export const TRAY_TIME = 3;
export const WASH_TIME = 1;

/** Sets of bowls and pots in the shop. */
export const DISH_SETS = 8;
export const TRAYS_AT_ONCE = 3;

/** What an afternoon at the neighbour's café pays. */
export const CAFE_PAY_CENTS = 2000;
