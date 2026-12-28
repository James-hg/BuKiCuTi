import type { Portion } from "../kitchen/food";
import type { Order } from "../trade/orderBook";
import type { Report } from "../trade/report";
import type { ObjectId, SceneId, Site } from "../types";

/** The open panel. Each opens at the spot of the same name. The table has none. */
export type Panel = Exclude<ObjectId, "entry" | "exit" | "table">;

export type StorageView = Readonly<{
  id: string;
  name: string;
  grams: number;
  limitGrams: number | null;
  contents: readonly Portion[];
}>;

/** What the screen shows: plain data, safe for React to keep. */
export type GameSnapshot = Readonly<{
  /** Game minutes from midnight at the start of day 1, as in every order. */
  now: number;
  day: number;
  minuteOfDay: number;
  cashCents: number;
  scene: SceneId;
  prompt: Site | null;
  panel: Panel | null;
  hands: Portion | null;
  fridge: Readonly<{
    name: string;
    actualC: number;
    targetC: number;
    doorOpen: boolean;
    shelves: readonly StorageView[];
  }>;
  crate: StorageView;
  orders: readonly Order[];
  report: Report;
}>;
