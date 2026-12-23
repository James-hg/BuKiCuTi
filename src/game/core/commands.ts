import type { Cell, ObjectId } from "../types";
import type { Basket } from "../trade/quote";

/** Everything the player can ask for. */
export type Command = Readonly<
  // Moving about
  | { type: "walk"; goal: Cell }
  | { type: "approach"; id: ObjectId }
  | { type: "interact" }
  | { type: "arrive" }
  | { type: "closePanel" }
  // Food
  | { type: "take"; from: string; lotId: string; grams: number }
  | { type: "put"; to: string }
  | { type: "setFridge"; targetC: number }
  // Buying
  | { type: "placeOrder"; supplierId: string; basket: Basket }
  | { type: "waitForDelivery" }
  | { type: "receiveOrder"; orderId: string }
>;

/** Why nothing happened. */
export type Refusal =
  | "notNow"
  | "noWayThere"
  | "nothingHere"
  | "notFound"
  | "badAmount"
  | "handsFull"
  | "handsEmpty"
  | "noRoom"
  | "emptyOrder"
  | "tooExpensive"
  | "nothingComing";

export type Reply = Readonly<{ ok: true } | { ok: false; reason: Refusal }>;

export const done: Reply = { ok: true };
export const refuse = (reason: Refusal): Reply => ({ ok: false, reason });
