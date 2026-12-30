import type { FoodId } from "../content/foods";
import type { BrothStep, PotId } from "../content/menu";
import type { Welcome } from "../story/shift";
import type { PageId } from "../story/story";
import type { Basket } from "../trade/quote";
import type { Cell, ObjectId } from "../types";

/** Everything the player can ask for. */
export type Command = Readonly<
  // Moving about
  | { type: "walk"; goal: Cell }
  | { type: "approach"; id: ObjectId }
  /** Does what the prompt offers: opens a panel, a door, or one of the acts below. */
  | { type: "interact" }
  | { type: "arrive" }
  | { type: "closePanel" }
  // Food
  | { type: "take"; from: string; lotId: string; grams: number }
  | { type: "put"; to: string }
  | { type: "takeTray"; from: string; trayId: string }
  | { type: "putTray"; to: string; trayId: string }
  | { type: "setFridge"; targetC: number }
  // Buying
  | { type: "placeOrder"; supplierId: string; basket: Basket }
  | { type: "waitForDelivery" }
  | { type: "receiveOrder"; orderId: string }
  | { type: "studyStock" }
  /** Null takes the alert away. */
  | { type: "setAlert"; foodId: FoodId; grams: number | null }
  // Cooking
  | { type: "study" }
  | { type: "practise"; steps: readonly BrothStep[] }
  | { type: "cookBroth" }
  | { type: "makeTray"; potId: PotId }
  // Tea for the line
  | { type: "makeTea" }
  | { type: "putTeaAway" }
  // Guests
  | { type: "takeOrder"; guestId: string; potId: PotId }
  | { type: "turnAway"; guestId: string }
  // The day
  | { type: "openShop"; hours: number }
  | { type: "closeShop" }
  | { type: "sleep" }
  | { type: "helpNextDoor" }
  | { type: "startNextMorning" }
  // The story
  | { type: "beginStory"; shopName: string }
  | { type: "declineStory" }
  | { type: "chooseWelcome"; welcome: Welcome }
  | { type: "readPage"; page: PageId }
  | Act
>;

/** Done standing at a spot, with no panel. The prompt offers them at the right time. */
export type Act = Readonly<
  | { type: "heat" }
  | { type: "lift" }
  | { type: "serve" }
  | { type: "collect" }
  | { type: "clearTable" }
  | { type: "wash" }
  | { type: "pourTea" }
>;

/** Why nothing happened. */
export type Refusal =
  | "notNow"
  /** Still at work on something. */
  | "busy"
  | "noWayThere"
  | "nothingHere"
  | "notFound"
  | "badAmount"
  | "handsFull"
  | "handsEmpty"
  | "noRoom"
  | "emptyOrder"
  | "tooExpensive"
  | "nothingComing"
  // Cooking
  | "badSteps"
  | "missingFood"
  | "noBroth"
  | "stoveFull"
  | "noCleanDishes"
  | "notReady"
  | "spoiled"
  // Guests
  | "wrongPot";

export type Reply = Readonly<{ ok: true } | { ok: false; reason: Refusal }>;

export const done: Reply = { ok: true };
export const refuse = (reason: Refusal): Reply => ({ ok: false, reason });
