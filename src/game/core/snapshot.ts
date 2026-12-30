import type { FoodId } from "../content/foods";
import type { PotId } from "../content/menu";
import type { DishesData } from "../kitchen/dishes";
import type { Portion } from "../kitchen/food";
import type { RecipeData } from "../kitchen/recipe";
import type { Dish, PotState } from "../kitchen/stove";
import type { Tray } from "../kitchen/tray";
import type { Phase } from "../service/day";
import type { GuestState } from "../service/guests";
import type { DayResult } from "../service/result";
import type { StoryData } from "../story/story";
import type { AlertsData } from "../trade/alerts";
import type { Order } from "../trade/orderBook";
import type { Report } from "../trade/report";
import type { ObjectId, SceneId, Site } from "../types";

/** The open panel. Each opens at the spot of the same name. */
export type Panel = Exclude<ObjectId, "entry" | "exit" | "table" | "sink">;

export type StorageView = Readonly<{
  id: string;
  name: string;
  /** Loose food and trays together. */
  grams: number;
  limitGrams: number | null;
  contents: readonly Portion[];
  trays: readonly Tray[];
}>;

export type StoveView = Readonly<{
  servings: number;
  /** When the batch now simmering is done, or null. */
  brothReadyAt: number | null;
  pots: readonly Readonly<{ id: string; potId: PotId; readyAt: number; state: PotState }>[];
}>;

/** A guest who is here. */
export type GuestView = Readonly<{
  id: string;
  look: number;
  state: Exclude<GuestState, "coming" | "gone">;
  /** 0 for the first in line. Null for whoever has the table. */
  place: number | null;
  /** What they ask for, in their own words. */
  words: string;
  /** What was written down. */
  ticket: PotId | null;
  /** When they give up, or null. */
  patienceEnds: number | null;
  /** They have had a cup of tea. */
  cup?: true;
}>;

/** What the player is busy with. Everything else waits until then. */
export type Work = Readonly<{
  what: "study" | "studyStock" | "practise" | "cookBroth" | "makeTray" | "makeTea" | "wash";
  from: number;
  until: number;
}>;

/** What the screen shows: plain data, safe for React to keep. */
export type GameSnapshot = Readonly<{
  /** Game minutes from midnight at the start of day 1, as in every order. */
  now: number;
  day: number;
  minuteOfDay: number;
  cashCents: number;
  scene: SceneId;
  /** The spot in reach, labelled with what E does there now. */
  prompt: Site | null;
  panel: Panel | null;
  work: Work | null;
  /** Loose food in hand. */
  hands: Portion | null;
  /** Trays in hand. */
  trays: readonly Tray[];
  /** The hot pot in hand. */
  dish: Dish | null;
  /** `cups` in the player's hands. `mayMake`: a pot can be made at the island now. */
  tea: Readonly<{ cups: number; mayMake: boolean }>;
  fridge: Readonly<{
    name: string;
    actualC: number;
    targetC: number;
    doorOpen: boolean;
    shelves: readonly StorageView[];
  }>;
  crate: StorageView;
  island: StorageView;
  stove: StoveView;
  dishes: DishesData;
  recipe: RecipeData & Readonly<{ learned: boolean }>;
  /** Those here now, in the order they came. */
  guests: readonly GuestView[];
  tableDirty: boolean;
  shop: Readonly<{
    phase: Phase;
    /** Today is the practice day. */
    practice: boolean;
    closesAt: number | null;
    /** Whether the time is right to open. There must be broth as well. */
    mayOpen: boolean;
    /** Too poor to cook anything: the café next door needs a hand. */
    stuck: boolean;
  }>;
  /** How today went, so far. */
  result: DayResult;
  /**
   * `mayChoose`: what to do for those who wait can be chosen now, at the sign.
   * `firstLunch`: the day of the lunch that ended chapter 1, or null if none is on record.
   */
  story: StoryData & Readonly<{ mayChoose: boolean; firstLunch: number | null }>;
  orders: readonly Order[];
  report: Report;
  stock: Readonly<{
    taughtBy: AlertsData["taughtBy"];
    /** From the second morning on, until it is learned. */
    mayStudy: boolean;
    foods: readonly Readonly<{
      foodId: FoodId;
      grams: number;
      /** Paid for and not yet collected. */
      comingGrams: number;
      /** Cooked or eaten, on average for each day that is over. */
      usedPerDay: number;
      level: number | null;
      low: boolean;
    }>[];
  }>;
}>;
